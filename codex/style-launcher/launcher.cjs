// 将启动等待与主题应用分开，避免 Theme Switcher 的 7 秒请求超时。
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const { promisify } = require('node:util');
const execFile = promisify(cp.execFile);

const app = process.env.CODEX_APP_PATH || '/Applications/ChatGPT.app';
const executable = path.join(app, 'Contents/MacOS/ChatGPT');
const cliCandidates = [
  process.env.CODEX_THEME_CLI,
  path.join(os.homedir(), 'Applications/CodexThemeSwitcher.app/Contents/Helpers/codex-theme'),
  '/Applications/CodexThemeSwitcher.app/Contents/Helpers/codex-theme',
].filter(Boolean);
const cli = cliCandidates.find(candidate => {
  try {
    fs.accessSync(candidate, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}) || cliCandidates[0];
const themeID = (process.env.CODEX_STYLE_THEME_ID || 'b4e5f620-92c0-48ca-8408-f1e281ce04a1').toLowerCase();
const logDirectory = path.join(os.homedir(), 'Library/Logs/CodexStyleLauncher');
const events = [];
const environment = { ...process.env, PATH: path.dirname(process.execPath) + ':' + (process.env.PATH || '/usr/bin:/bin:/usr/sbin:/sbin') };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function record(stage, details = {}) {
  events.push({ time: new Date().toISOString(), stage, ...details });
  fs.writeFileSync(path.join(logDirectory, 'last-run.json'), JSON.stringify(events, null, 2));
}

async function command(file, args, timeout = 15000) {
  return execFile(file, args, { env: environment, timeout, maxBuffer: 1048576 });
}

async function status() {
  const { stdout } = await command(cli, ['status', '--codex-app', app]);
  const result = JSON.parse(stdout);
  if (!result.ok || !result.data?.status) throw Error('无法读取 Theme Switcher 状态。');
  return result.data.status;
}

async function processes() {
  const { stdout } = await command('/bin/ps', ['-axo', 'pid=,command=']);
  return stdout.split('\n').flatMap(line => {
    const match = line.match(/^\s*(\d+)\s+(.+)$/);
    return match && (match[2] === executable || match[2].startsWith(executable + ' '))
      ? [{ pid: Number(match[1]), command: match[2] }] : [];
  });
}

async function connectionReady(port) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(1000) });
    const targets = await response.json();
    return Array.isArray(targets) && targets.some(target => target.type === 'page'
      && /^app:\/\/-\/index\.html(?:[?#]|$)/.test(target.url || '')
      && !(target.url || '').includes('avatar-overlay'));
  } catch {
    return false;
  }
}

async function ensureConnection(port) {
  if (await connectionReady(port)) {
    record('connection-reused');
    return;
  }
  if ((await processes()).length) {
    record('quit-requested');
    await command('/usr/bin/osascript', ['-e', 'tell application id "com.openai.codex" to quit'], 35000);
    const quitDeadline = Date.now() + 30000;
    while ((await processes()).length && Date.now() < quitDeadline) await sleep(500);
    if ((await processes()).length) throw Error('Codex 尚未退出。请处理其保存或退出提示后重试；启动器没有强制结束它。');
    record('quit-complete');
  }
  // 确认旧进程退出后，再由 Launch Services 创建带参数的新实例。
  await command('/usr/bin/open', ['-n', '-a', app, '--args',
    '--remote-debugging-address=127.0.0.1', `--remote-debugging-port=${port}`,
    `--remote-allow-origins=http://127.0.0.1:${port}`]);
  record('launch-requested', { port });
  const launchDeadline = Date.now() + 60000;
  while (Date.now() < launchDeadline) {
    if (await connectionReady(port)) {
      record('connection-ready', { processes: await processes() });
      return;
    }
    await sleep(500);
  }
  throw Error('Codex 已启动，但 60 秒内未建立主题连接。已停止，不会反复重启。');
}

function failureMessage(error) {
  try {
    return JSON.parse(error.stderr || error.stdout).error?.message || error.message;
  } catch {
    return error.message;
  }
}

async function main() {
  fs.mkdirSync(logDirectory, { recursive: true });
  record('started');
  fs.accessSync(cli, fs.constants.X_OK);
  fs.accessSync(executable, fs.constants.X_OK);
  const initial = await status();
  record('initial-status', { status: initial });
  const port = initial.debugPort;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Theme Switcher 返回了无效的连接端口。');
  await ensureConnection(port);
  let applyError;
  try {
    // 不使用 --launch；此时已确认 Codex 连接可用。
    const { stdout } = await command(cli, ['apply', '--id', themeID, '--codex-app', app], 30000);
    const result = JSON.parse(stdout);
    if (!result.ok) throw Error(result.error?.message || '主题应用失败。');
    record('apply-returned', { ok: result.ok });
  } catch (error) {
    applyError = failureMessage(error);
    record('apply-response-error', { message: applyError });
  }
  // 请求超时不代表后台未完成；只回读结果，不重复重启或重复应用。
  const verifyDeadline = Date.now() + 25000;
  let lastStatusError;
  do {
    try {
      const current = await status();
      if (current.isInjected && current.activeThemeID?.toLowerCase() === themeID) {
        record('verified', { status: current, processes: await processes() });
        await command('/usr/bin/open', ['-a', app]);
        return;
      }
    } catch (error) {
      lastStatusError = failureMessage(error);
    }
    await sleep(1000);
  } while (Date.now() < verifyDeadline);
  throw Error('连接已建立，但未确认样式应用成功。' + (applyError || lastStatusError || ''));
}

main().catch(error => {
  const message = failureMessage(error);
  try { record('failed', { message }); } catch {}
  process.stderr.write(message + '\n诊断记录：' + path.join(logDirectory, 'last-run.json') + '\n');
  process.exitCode = 1;
});
