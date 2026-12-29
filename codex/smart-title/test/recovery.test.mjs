import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { retitle } from '../plugins/codex-smart-title/engine.mjs';
import { StateStore } from '../plugins/codex-smart-title/vendor/agy/state.mjs';
import { createDefaultConfig } from '../plugins/codex-smart-title/vendor/agy/config.mjs';
import { cleanText, loadSummary } from '../plugins/codex-smart-title/history.mjs';

test('外发前隐藏常见密钥和路径，保留工单编号', () => {
  const raw = ['aws_secret_access_key = ExampleKey', 'glpat-ExampleGitlabSecret', 'npm_ExamplePackageToken',
    '密码是 ExamplePass', '~/.ssh/ExampleKey', '/private/tmp/ExampleFolder', '/Volumes/ExampleFolder',
    '\x60token ExampleSecret\x60', '\x60DEMO-123\x60'].join('\n');
  const clean = cleanText(raw);
  assert.doesNotMatch(clean, /Example/);
  assert.match(clean, /DEMO-123/);
});

test('多页摘要按时间排列，限制长度，关闭助手时只取用户文本', async () => {
  const turns = Array.from({length: 140}, (_, i) => ({ id: String(i), status:'completed', items:[
    {type:'userMessage',content:[{type:'text',text:'请求'+i}]},
    {type:'agentMessage',phase:'final_answer',text:'助手回复'},
  ] }));
  const api = { async turns({cursor=0, limit, sortDirection}) {
    const all = sortDirection === 'asc' ? turns : [...turns].reverse();
    return {data:all.slice(cursor,cursor+limit), nextCursor:cursor+limit};
  }};
  const summary = await loadSummary(api,'139',{ includeAssistantReply:false, maxTranscriptChars:16000 });
  assert.equal(summary.firstUserMessage,'请求0');
  const messages=JSON.parse(summary.excerpt).messages;
  assert.equal(messages.at(-1).text,'请求139');
  assert.ok(messages.every(m=>m.role==='user'));
});

test('写成功后复读超时，下一轮从待确认值恢复且不误锁', async t => {
  const dir = mkdtempSync(join(tmpdir(),'codex-verify-'));
  t.after(() => rmSync(dir,{ recursive:true, force:true }));
  const config = createDefaultConfig();
  config.gemini.apiKey = 'mock-key';
  const settings = () => ({ exists:true, config, prompt:{ rules:'测试' } });
  const thread = { id:'demo', name:'初始', originator:'Codex Desktop', source:'vscode', threadSource:'user', ephemeral:false };
  let readFailed = false;
  const run = turnId => retitle({
    id:thread.id, turnId, settings, store:new StateStore(join(dir,'state.json'),null),
    api: {
      async read() {
        if (readFailed) { readFailed=false; throw Error('timeout'); }
        return thread;
      },
      async turns() { return {data:[{id:turnId,status:'completed',items:[
        {type:'userMessage',content:[{type:'text',text:'讨论绘画'+turnId}]},
      ]}]}; },
      async write(name) { thread.name=name; readFailed=true; },
    },
    generate:async()=>({decision:'rewrite',title:'方案｜绘画入门课程'}),
  });
  assert.equal((await run('1')).reason,'update-title-failed');
  assert.equal((await run('2')).reason,'cooldown-throttled');
  thread.name='个人标题';
  assert.equal((await run('3')).reason,'user-edited-locked');
});
