import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

// 只在发布时同步。运行时不加载其他工作区中的可执行文件。
const source = join(homedir(), 'Tools/agy-smart-title');
const target = fileURLToPath(new URL('../plugins/codex-smart-title/vendor/agy/', import.meta.url));
const git = (...args) => execFileSync('git', ['-C', source, ...args], { encoding: 'utf8' }).trim();
const rev = git('rev-parse', 'HEAD');
if (git('status', '--porcelain', '--', 'lib', 'LICENSE')) throw Error('请先核对 agy-smart-title 的未提交变更');
const read = name => readFileSync(join(source, name), 'utf8');
function replaceOnce(text, from, to) {
  const parts = text.split(from);
  if (parts.length !== 2) throw Error('上游接口已变化，请检查同步脚本');
  return parts.join(to);
}

// 保留上游引擎，注入内存中的 Codex 消息，避免写入中间对话文件。
let engine = read('lib/title-engine.mjs');
engine = replaceOnce(engine, '    generateTitleImpl = generateTitle,', '    getSummary,\n    generateTitleImpl = generateTitle,');
engine = replaceOnce(engine, '    this.apiClient = apiClient;', '    this.getSummary = getSummary;\n    this.apiClient = apiClient;');
engine = replaceOnce(engine, 'const resolvedTranscript = resolveTranscriptPath', 'const resolvedTranscript = this.getSummary ? null : resolveTranscriptPath');
engine = replaceOnce(engine, 'if (!resolvedTranscript)', 'if (!this.getSummary && !resolvedTranscript)');
engine = replaceOnce(engine, 'summary = parseTranscriptSummary(resolvedTranscript, {', 'summary = this.getSummary ? await this.getSummary(config) : parseTranscriptSummary(resolvedTranscript, {');
const parser = replaceOnce(read('lib/transcript.mjs'), '  const userIndices = [];',
  '  return summarizeMessages(messages, maxTranscriptChars);\n}\n\nexport function summarizeMessages(messages, maxTranscriptChars) {\n  const userIndices = [];');
mkdirSync(target, { recursive: true });
const write = (name, text) => writeFileSync(join(target, name), text);
for (const file of ['paths', 'config', 'proxy-fetch', 'state']) write(file + '.mjs', read('lib/' + file + '.mjs'));
// 格式不符合 Codex 规范时，沿用 agy 原有的备用模型和预算检查。
const providers = replaceOnce(read('lib/providers.mjs'), '        if (formatError) {',
  "        if (decision === 'rewrite' && deps.validateTitle && !deps.validateTitle(finalTitle)) formatError = 'invalid-title';\n        if (formatError) {");
write('providers.mjs', providers);
write('transcript.mjs', parser);
write('title-engine.mjs', engine);
write('LICENSE', read('LICENSE'));
write('SOURCE', 'https://github.com/tyler4400/agy-smart-title/tree/' + rev + '\nSee scripts/sync-agy.mjs for the in-memory transcript adapter.\n');
