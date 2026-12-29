import assert from 'node:assert/strict';
import test from 'node:test';
import { eligible, selectMessages } from '../plugins/codex-smart-title/history.mjs';

const ID = 'thread-fake-1';
const BASE = { id: ID, originator: 'Codex Desktop', source: 'vscode', threadSource: 'user', ephemeral: false };

const user = (text) => ({ type: 'userMessage', content: [{ type: 'text', text }] });
const agent = (text, phase = 'final_answer') => ({ type: 'agentMessage', phase, text });
const turn = (items, status = 'completed') => ({ status, items });
const select = (turns) => selectMessages(turns, { includeAssistantReply: true });

test('eligible：只有来源完全匹配且无父/分叉关系才为真', () => {
  assert.equal(eligible(BASE, ID), true);
  assert.equal(eligible(BASE, 'other-id'), false);
  const bad = [{ originator: 'Codex CLI' }, { source: 'cli' }, { threadSource: 'subagent' }, { ephemeral: true },
    { parentThreadId: 'p' }, { attachedToThreadId: 'a' }, { forkedFromId: 'f' }];
  for (const patch of bad) {
    assert.equal(eligible({ ...BASE, ...patch }, ID), false, JSON.stringify(patch));
  }
});

test('selectMessages：只取 completed 回合的用户文本与 final_answer，保持正序', () => {
  const turns = [
    turn([user('第一问'), agent('第一答')]),
    turn([user('进行中'), agent('不应出现')], 'inProgress'),
    turn([user('第二问'), agent('第二答')]),
  ];
  assert.deepEqual(select(turns), [
    { role: 'user', text: '第一问' },
    { role: 'assistant', text: '第一答' },
    { role: 'user', text: '第二问' },
    { role: 'assistant', text: '第二答' },
  ]);
});

test('selectMessages：忽略工具、commentary、附件、未来类型与空消息', () => {
  const turns = [
    turn([
      { type: 'userMessage', content: [{ type: 'text', text: '看看这个' }, { type: 'image', url: 'fake' }, { type: 'futurePart', text: '未来内容' }] },
      { type: 'commandExecution', command: 'ls', aggregatedOutput: '工具输出' },
      agent('过程说明', 'commentary'),
      { type: 'futureItem', text: '未来条目' },
      { type: 'system', text: '系统消息' },
      user('   '),
      agent('', 'final_answer'),
      agent('最终回答'),
    ]),
    // 非用户消息开头的回合整体忽略
    turn([agent('孤立回答'), user('孤立提问')]),
  ];
  assert.deepEqual(select(turns), [
    { role: 'user', text: '看看这个' },
    { role: 'assistant', text: '最终回答' },
  ]);
});

test('selectMessages：过滤整条注入消息，保留单独的正常用户文本', () => {
  const turns = [
    turn([user('# AGENTS.md instructions for /fake/repo\n\n<INSTRUCTIONS>规则</INSTRUCTIONS>'),
      user('<environment_context>\n  <cwd>/fake</cwd>\n</environment_context>'), user('请帮我重构登录模块'), agent('好的')]),
  ];
  assert.deepEqual(select(turns), [
    { role: 'user', text: '请帮我重构登录模块' },
    { role: 'assistant', text: '好的' },
  ]);
});

test('selectMessages：代码块、密钥、绝对用户路径、URL query 不外发', () => {
  const secrets = [
    'ghp_' + 'A1b2'.repeat(9),
    'Bearer fakeBearerToken1234567890',
    'api_key=fakeApiKeyValue99',
    'sk-' + 'FakeOpenAiKey'.repeat(3),
    '/Users/fakeuser/project/src/main.js',
    'C:\\Users\\fakeuser\\project\\main.js',
    'https://example.invalid/cb?code=fakeQueryCode&state=zz',
    'const leakedCodeBlock = 1;',
  ];
  const turns = [
    turn([
      user(`token ${secrets[0]}`),
      user(`Authorization: ${secrets[1]}`),
      user(`配置 ${secrets[2]}`),
      user(`key ${secrets[3]}`),
      user(`打开 ${secrets[4]}`),
      user(`打开 ${secrets[5]}`),
      user(`访问 ${secrets[6]}`),
      user(`代码如下\n\`\`\`js\n${secrets[7]}\n\`\`\``),
      agent(`回答含 ${secrets[0]} 与 ${secrets[3]}`),
      agent(`看 ${secrets[4]} 与 ${secrets[6]}`),
      agent(`示例\n\`\`\`\n${secrets[7]}\n\`\`\``),
      user('这条正常消息应保留'),
    ]),
  ];
  const out = select(turns);
  const joined = out.map((m) => m.text).join('\n');
  for (const secret of secrets) {
    assert.ok(!joined.includes(secret), `泄露: ${secret}`);
  }
  for (const fragment of ['fakeuser', 'fakeQueryCode', 'leakedCodeBlock', '```']) {
    assert.ok(!joined.includes(fragment), `泄露片段: ${fragment}`);
  }
  assert.ok(out.some((m) => m.role === 'user' && m.text === '这条正常消息应保留'));
});
