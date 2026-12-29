import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { retitle, validTitle } from '../plugins/codex-smart-title/engine.mjs';
import { StateStore } from '../plugins/codex-smart-title/vendor/agy/state.mjs';
import { createDefaultConfig } from '../plugins/codex-smart-title/vendor/agy/config.mjs';

function sample(t) {
  const work = mkdtempSync(join(tmpdir(), 'title-unittest-'));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  const id = 'local', path = join(work, 'state.json');
  let now = Date.now(), calls = 0;
  const store = () => new StateStore(path, null, () => now);
  const config = createDefaultConfig();
  config.gemini.apiKey = 'fake-gemini-key-for-mock';
  config.separatorNormalize = true;
  const settings = () => ({ exists: true, config, prompt: { rules: '前缀｜主体' } });
  const meta = { id, ephemeral: false, source: 'vscode', originator: 'Codex Desktop', threadSource: 'user', name: 'Plan a bike ride' };
  const turn = { id: 'one', status: 'completed', items: [
    { type: 'userMessage', content: [{ type: 'text', text: '设计自行车预约系统' }] },
    { type: 'agentMessage', phase: 'final_answer', text: '按时段预约。' },
  ] };
  const writes = [];
  const api = {
    async read() { return { ...meta }; },
    async turns() { return { data: [turn] }; },
    async write(title) { meta.name = title; writes.push(title); },
  };
  const result = { decision: 'rewrite', title: '方案｜自行车预约系统', model: 'mock' };
  const run = (overrides = {}) => retitle({ id, turnId: turn.id, store: store(), api, settings,
    generate: async () => { calls++; return result; }, ...overrides });
  const next = () => { now += 121000; turn.id += '2'; turn.items[0].content[0].text += '，现在开始实现。'; };
  return { meta, turn, writes, run, result, next, config, store, calls: () => calls };
}

test('真实 agy 引擎，首次改名、重复回调、冷却、前缀改变、保持', async t => {
  const s = sample(t);
  assert.equal((await s.run()).action, 'updated');
  assert.equal((await s.run()).reason, 'duplicate');
  s.turn.id = 'two';
  s.turn.items[0].content[0].text += '看一下';
  assert.equal((await s.run()).reason, 'cooldown-throttled');
  s.next();
  s.result.title = '实现｜自行车预约系统';
  assert.equal((await s.run()).action, 'updated');
  s.next();
  s.result.decision = 'keep';
  assert.equal((await s.run()).reason, 'follow-kept');
  assert.equal(s.calls(), 3);
  assert.deepEqual(s.writes, ['方案｜自行车预约系统', '实现｜自行车预约系统']);
});

test('下轮开始前的手改锁定，之后即使改回也不再跟随', async t => {
  const s = sample(t);
  await s.run();
  s.next();
  s.meta.name = '自己起名';
  assert.equal((await s.run()).reason, 'user-edited-locked');
  s.meta.name = s.result.title;
  assert.equal((await s.run()).reason, 'user-locked');
  assert.equal(s.calls(), 1);
});

test('模型等待期间的手改锁定，绝不覆盖', async t => {
  const s = sample(t);
  const r = await s.run({ generate: async () => { s.meta.name = '自己的标题'; return s.result; } });
  assert.equal(r.reason, 'user-edited-locked');
  assert.equal(s.writes.length, 0);
  assert.equal(s.store().getSession('local').userLocked, true);
});

test('生成期间发生新回合，过期任务不得写入', async t => {
  const s = sample(t);
  assert.equal((await s.run({ generate: async () => { s.next(); return s.result; } })).reason, 'stale-turn');
  assert.equal(s.writes.length, 0);
});

test('首次请求失败仍保护用户后续修改', async t => {
  const s = sample(t);
  const r = await s.run({ generate: async () => { throw Error('offline'); } });
  assert.equal(r.action, 'error');
  s.next(); s.meta.name = '新的手改';
  assert.equal((await s.run()).reason, 'user-edited-locked');
  assert.equal(s.writes.length, 0);
});

test('小时预算按进程共享状态限制', async t => {
  const s = sample(t);
  s.config.maxCallsPerHour = 1;
  await s.run(); s.next();
  assert.equal((await s.run()).reason, 'hourly-budget-exceeded');
  assert.equal(s.calls(), 1);
});

test('空标题、异常标题、无效前缀与旧日期', async t => {
  for (const value of ['', 'foo', '测试|标题', '测试｜1224｜日期', '测试｜xxx\nxxx', '其它｜内容', '求知｜']) {
    assert.equal(validTitle(value), false, value);
  }
  const s = sample(t);
  s.meta.name = null;
  assert.equal((await s.run()).action, 'updated');
});

test('写入后读回不符则锁定，不标记成功', async t => {
  const s = sample(t);
  const result = await s.run({ api: {
    async read() { return s.meta; },
    async turns() { return { data: [s.turn] }; },
    async write() { s.meta.name = '手动'; },
  } });
  assert.equal(result.reason, 'write-not-confirmed');
  assert.equal(s.store().getSession('local').userLocked, true);
});

test('外发只含清洗后的消息与合法旧标题，不包含工具数据；上限 16000', async t => {
  const s = sample(t);
  s.turn.items[0].content[0].text += 'abcdef'.repeat(6000);
  s.turn.items.splice(1,0,{ type:'functionCallOutput', text:'unsafe-tool-result' });
  s.meta.name = '测试｜api_key=unsafe-value';
  let prompt;
  await s.run({ generate: async (_, input) => { prompt = input; return s.result; } });
  assert.ok(prompt.excerpt.length <= 16000);
  assert.equal(prompt.currentTitle, '');
  assert.doesNotMatch(prompt.excerpt, /unsafe-tool-result/);
});
