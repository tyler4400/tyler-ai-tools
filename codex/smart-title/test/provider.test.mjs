import test from 'node:test';
import assert from 'node:assert/strict';
import { generateTitle } from '../plugins/codex-smart-title/vendor/agy/providers.mjs';
import { createDefaultConfig } from '../plugins/codex-smart-title/vendor/agy/config.mjs';
import { validTitle } from '../plugins/codex-smart-title/engine.mjs';
import { cleanText } from '../plugins/codex-smart-title/history.mjs';

test('不符合前缀格式时，按 agy 的备用模型和调用计数机制重试', async () => {
  const config = createDefaultConfig();
  config.gemini.apiKey = 'fake-dry-run-only';
  config.gemini.model = 'first';
  config.gemini.fallbackModel = 'second';
  let count = 0;
  const result = await generateTitle(config, { targetLanguage: 'zh-CN', excerpt: '{"messages":[]}' }, {
    validateTitle: validTitle,
    onBeforeRequest() { count++; },
    async fetchImpl(url) {
      const title = url.includes('/first:') ? '遗漏前缀' : '实现｜望远镜预约功能';
      return { ok: true, json: async () => ({
        candidates: [{ content: { parts: [{ text: '<title>' + title + '</title>' }] } }],
      }) };
    },
  });
  assert.equal(result.usedFallback, true);
  assert.equal(result.title, '实现｜望远镜预约功能');
  assert.equal(count, 2);
});

test('嵌套围栏、注入片段和连接字符串均从摘录剔除', () => {
  const hidden = ['开始', '~~~~', '\x60\x60\x60', 'private-code', '\x60\x60\x60', '~~~~',
    '继续 <environment_context>private-context</environment_context> 外部',
    'postgres://someone:private-secret@example.invalid/database',
    'xoxc-private-secret', '-----BEGIN PGP PRIVATE KEY BLOCK-----', 'private-key', '-----END PGP PRIVATE KEY BLOCK-----'];
  const output = cleanText(hidden.join('\n'));
  assert.doesNotMatch(output, /private-/);
  assert.match(output, /继续\s+外部/);
});
