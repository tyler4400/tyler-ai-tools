import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';

const codex = '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex';

// 单个请求串行处理。只对已指定的线程执行 元数据和分页摘要读取及命名，绝不 resume 或启动新回合。
export async function withThread(id, run) {
  const child = spawn(codex, ['app-server', '--stdio', '--disable', 'plugins', '--disable', 'hooks'], {
    cwd: homedir(), stdio: ['pipe', 'pipe', 'ignore'],
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let sequence = 0;
  let failed = false;
  const stop = () => { failed = true; child.kill(); };
  child.on('error', stop);
  child.stdin.on('error', stop);
  const timeout = setTimeout(stop, 90000);
  const send = obj => child.stdin.write(JSON.stringify(obj) + '\n');
  async function request(method, params) {
    if (failed) throw new Error('server-offline');
    const id = ++sequence;
    send({ id, method, params });
    while (true) {
      const { value, done } = await lines.next();
      if (done) throw new Error('server-closed');
      const response = JSON.parse(value);
      if (response.id !== id) continue;
      if (response.error) throw new Error(method + ':' + response.error.code);
      return response.result;
    }
  }
  try {
    await request('initialize', { clientInfo: { name: 'codex_smart_title', version: '1.0.0' } });
    send({ method: 'initialized', params: {} });
    return await run({
      read: async () => (await request('thread/read', { threadId: id, includeTurns: false })).thread,
      turns: options => request('thread/turns/list', { ...options, threadId: id }),
      write: name => request('thread/name/set', { threadId: id, name }),
    });
  } finally {
    clearTimeout(timeout);
    child.stdin.end();
    setTimeout(() => child.kill(), 1500).unref();
  }
}
