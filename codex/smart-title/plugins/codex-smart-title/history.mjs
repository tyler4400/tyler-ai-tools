import { summarizeMessages } from './vendor/agy/transcript.mjs';

export function eligible(thread, id) {
  return thread?.id === id && thread.originator === 'Codex Desktop'
    && thread.source === 'vscode' && thread.ephemeral === false
    && (thread.threadSource === 'user' || (thread.historyMode === 'legacy' && thread.threadSource == null))
    && !thread.parentThreadId && !thread.attachedToThreadId && !thread.forkedFromId;
}

const injection = /<(environment_context|INSTRUCTIONS|system-reminder|send_user_message_question_reply|permissions|app-context|user_instructions|oai-mem-citation)\b[^>]*>[\s\S]*?(?:<\/\1>|$)/gi;

// 只有同一种字符且长度足够的围栏能结束代码段。
function stripBlocks(text) {
  const lines = [];
  let delimiter;
  for (const line of text.split(/\r?\n/)) {
    const marker = line.trimStart().match(/^(\x60{3,}|~{3,})(.*)$/);
    if (delimiter) {
      if (marker?.[1].startsWith(delimiter) && !marker[2].trim()) delimiter = null;
    } else if (marker) {
      delimiter = marker[1];
      lines.push('[code]');
    } else {
      lines.push(line);
    }
  }
  return lines.join('\n');
}

// 工具、路径、密钥和富媒体不参与命名。一般自然语言中的敏感内容仍需要用户自行判断。
export function cleanText(input) {
  if (typeof input !== 'string' || /^# AGENTS\.md instructions\b/i.test(input.trimStart())) return '';
  return stripBlocks(input.replace(injection, ' '))
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/(\x60{3,}|~{3,})[\s\S]*?(?:\1|$)/g, ' [code] ')
    .replace(/\x60([^\x60\n]*)\x60/g, (_, text) => /^[A-Za-z][\w.-]{0,38}$/.test(text) ? text : ' [code] ')
    .replace(/-----BEGIN [^-]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY(?: BLOCK)?-----|$)/gi, '[redacted]')
    .replace(/\b(?:[a-z][a-z\d+.-]{0,20}:\/\/|data:)[^\s<>)]+/gi, '[link]')
    .replace(/(?:~\/|[A-Z]:\\|\/(?:Users|home|private|Volumes|var|tmp|etc|opt|root|mnt|srv|usr|Library)\/)[^\s)]+/gi, '[path]')
    .replace(/(?:sk-[\w-]{12,}|AIza[\w-]{25,}|gh[opusr]_[\w-]{12,}|github_pat_[\w-]+|glpat-[\w-]{8,}|npm_[\w-]{10,}|xox[baprscde]-[\w-]+|AKIA[A-Z0-9]{16}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/g, '[redacted]')
    .replace(/(["']?(?:api[_ -]?key|[\w-]{0,48}(?:[_-]key|password|passwd|token|secret|access[_-]?key)|authorization|cookie|密钥|密码)["']?\s*(?:[:=：]|是|为)\s*)(?:"[^"]*"|'[^']*'|[^\r\n]*)/gi, '$1[redacted]')
    .replace(/\b[\w.+-]{1,128}@[\w.-]{1,255}\.\w{2,}/g, '[email]')
    .trim();
}

export function selectMessages(turns, { includeAssistantReply = true } = {}) {
  const messages = [];
  for (const turn of turns) {
    if (turn.status !== 'completed' || turn.items?.[0]?.type !== 'userMessage') continue;
    let hasUser = false;
    for (const item of turn.items) {
      if (item.type === 'userMessage') {
        const text = (item.content ?? []).filter(c => c.type === 'text')
          .map(c => cleanText(c.text)).filter(Boolean).join('\n');
        if (text) {
          messages.push({ role: 'user', text });
          hasUser = true;
        }
      } else if (hasUser && includeAssistantReply && item.type === 'agentMessage' && item.phase === 'final_answer') {
        const text = cleanText(item.text);
        if (text) messages.push({ role: 'assistant', text });
      }
    }
  }
  return messages;
}

// summary 只取用户消息与最后的回答。长历史优先首轮和近期，最终字数交给 agy 的时间线采样。
export async function loadSummary(api, turnId, config) {
  const recent = [];
  let cursor;
  for (let i = 0; i < 4; i++) {
    const page = await api.turns({ cursor, limit: 32, sortDirection: 'desc', itemsView: 'summary' });
    if (!i && (page.data[0]?.id !== turnId || !selectMessages(page.data.slice(0, 1)).length)) return null;
    recent.push(...page.data);
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  const first = cursor ? (await api.turns({ limit: 4, sortDirection: 'asc', itemsView: 'summary' })).data : [];
  const turns = [...new Map([...first, ...recent.reverse()].map(t => [t.id, t])).values()];
  const messages = selectMessages(turns, config);
  return summarizeMessages(messages, config.maxTranscriptChars);
}
