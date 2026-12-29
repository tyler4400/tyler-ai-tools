import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { checkProviderReadiness, loadConfigDetailed, resolvePromptRules, resolveUserPath } from './vendor/agy/config.mjs';

export const dir = join(process.env.CODEX_HOME || join(homedir(), '.codex'), 'smart-title');
export const pausePath = join(dir, 'paused');
const configPath = join(homedir(), '.gemini/antigravity/plugin_data/agy-smart-title/config.json');
const promptPath = join(homedir(), 'Tools/agy-smart-title/prompts/prefix-zh.md');
const official = 'https://generativelanguage.googleapis.com/v1beta';

// 复用 agy 的用户文件，绝不复制 key，也不跟随其他提供商或第三方网关。
export function settings() {
  const snapshot = loadConfigDetailed(configPath);
  const { config, exists, error } = snapshot;
  const fail = reason => ({ exists, error: reason, errorCode: reason });
  if (error || !exists) return fail('config-invalid');
  if (existsSync(pausePath) || !config.enabled) return fail('paused');
  if (config.provider !== 'gemini-api' || config.gemini.baseUrl !== official) return fail('provider-blocked');
  const raw = JSON.parse(readFileSync(configPath, 'utf8'));
  if (raw.provider !== 'gemini-api' || !raw.gemini || !raw.gemini.model?.trim()) return fail('config-invalid');
  const env = { AGY_SMART_TITLE_DATA_DIR: dirname(configPath) };
  if (config.gemini.apiKeyFile) config.gemini.apiKeyFile = resolveUserPath(config.gemini.apiKeyFile, env);
  const path = resolveUserPath(config.promptFile, env);
  if (path !== promptPath) return fail('rules-invalid');
  const prompt = resolvePromptRules(config, env);
  if (prompt.error || prompt.path !== promptPath || !prompt.rules) return fail('rules-invalid');
  if (!checkProviderReadiness(config).ready) return fail('provider-not-ready');
  return {
    exists: true, prompt,
    config: {
      ...config, openai: {}, language: 'zh-CN', updateMode: 'smart-follow',
      maxTranscriptChars: Math.min(config.maxTranscriptChars || 16000, 16000),
      includeAssistantReply: config.includeAssistantReply, separatorNormalize: true,
      timeoutMs: Math.min(config.timeoutMs, 15000),
    },
  };
}
