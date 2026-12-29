import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { StateStore, readRecentActivities } from './vendor/agy/state.mjs';
import { dir, pausePath, settings } from './settings.mjs';
import { withThread } from './server.mjs';
import { retitle } from './engine.mjs';
import { eligible } from './history.mjs';

const [command, id] = process.argv.slice(2);
const state = join(dir, 'state.json');
const log = join(dir, 'activity.jsonl');
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const isHook = command === 'stop';
process.umask(0o077);

// macOS 的 lockf 可锁定继承的文件描述符。进程退出即释放，避免意外中断留下永久锁。
async function serialized(fn) {
  const fd = openSync(join(dir, 'engine.lock'), 'a', 0o600);
  try {
    const lock = spawnSync('/usr/bin/lockf', ['-s', '-t', '45', '3'], {
      stdio: ['ignore', 'ignore', 'ignore', fd],
    });
    if (lock.status !== 0) throw Error('lock-timeout');
    if (existsSync(state)) {
      const data = JSON.parse(readFileSync(state, 'utf8'));
      if (data?.version !== 1 || !data.budget || !data.sessions || Array.isArray(data.sessions)) {
        throw Error('invalid-state');
      }
    }
    // 上游的活动日志带标题和错误详情。此处只记录操作、原因和会话 ID。
    const store = new StateStore(state, null);
    return await fn(store);
  } finally {
    closeSync(fd);
  }
}

function record(conversationId, result) {
  if (result.reason === 'not-desktop-root') return;
  if (existsSync(log) && statSync(log).size >= 1024 * 1024) renameSync(log, log + '.1');
  const event = { time: new Date(), conversationId, action: result.action, reason: result.reason };
  writeFileSync(log, JSON.stringify(event) + '\n', { flag: 'a', mode: 0o600 });
}

async function stop() {
  const { session_id: id, turn_id: turnId, hook_event_name, stop_hook_active, agent_id } = JSON.parse(readFileSync(0, 'utf8'));
  if (hook_event_name !== 'Stop' || !uuid.test(id) || !uuid.test(turnId) || stop_hook_active || agent_id || existsSync(pausePath)) return;
  try {
    // Stop 可早于持久化完成，留出短暂时间给宿主保存最后一条消息和自动标题。
    await wait(1200);
    await serialized(async store => {
      if (store.getSession(id)?.userLocked) return;
      const snap = settings();
      if (snap.error) return record(id, { action: 'skipped', reason: snap.errorCode });
      const result = await withThread(id, api => retitle({ id, turnId, api, store, settings }));
      record(id, result);
    });
  } catch (error) {
    const reason = ['invalid-state', 'lock-timeout', 'server-offline', 'server-closed'].includes(error.message)
      ? error.message : 'hook-error';
    record(id, { action: 'error', reason });
  }
}

async function main() {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (isHook) return stop();
  if (command === 'pause') return writeFileSync(pausePath, '');
  if (command === 'resume') return rmSync(pausePath, { force: true });
  if (command === 'logs') return console.table(readRecentActivities(log, 20));
  if (command === 'status') {
    const { config, errorCode } = settings();
    const info = await serialized(async store => ({ budget: store.getBudgetSnapshot(),
      tracked: Object.keys(store.data.sessions).length,
      locked: Object.values(store.data.sessions).filter(s => s.userLocked).length }));
    return console.log({ status: errorCode || 'ready', model: config?.gemini.model, maxChars: config?.maxTranscriptChars, ...info, dir });
  }
  if (!['lock', 'unlock'].includes(command) || !uuid.test(id)) throw Error('usage');
  return serialized(async store => {
    if (command === 'lock') {
      store.upsertSession(id, { userLocked: true });
    } else {
      const thread = await withThread(id, api => api.read());
      if (!eligible(thread, id)) throw Error('not-desktop-root');
      store.upsertSession(id, { userLocked: false, pendingTitle: null, lastAutoTitle: thread.name ?? '', lastContentHash: '', lastAttemptAt: 0 });
    }
    console.log(command, id);
  });
}

try {
  await main();
} catch {
  if (!isHook) {
    console.error('操作失败。请检查状态文件、线程 ID 和参数：status | logs | pause | resume | lock <id> | unlock <id>');
    process.exitCode = 1;
  }
} finally {
  if (isHook) console.log('{}');
}
