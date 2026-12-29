import { setTimeout as wait } from 'node:timers/promises';
import { TitleEngine } from './vendor/agy/title-engine.mjs';
import { generateTitle } from './vendor/agy/providers.mjs';
import { cleanText, eligible, loadSummary } from './history.mjs';

export function validTitle(title) {
  return typeof title === 'string' && /^\p{Script=Han}{2}｜[^｜|\p{Cc}]{1,56}$/u.test(title)
    && title === cleanText(title) && !/^(?:读票|面试|其它|杂项|综合)｜/.test(title);
}

const skipped = reason => ({ action: 'skipped', reason });

export async function retitle({ id, turnId, api, store, settings, generate = generateTitle }) {
  let prev = store.getSession(id);
  if (prev?.userLocked) return skipped('user-locked');
  if (prev?.lastTurn === turnId) return skipped('duplicate');
  let first = await api.read();
  if (!eligible(first, id)) return skipped('not-desktop-root');

  async function latest() {
    const { data } = await api.turns({ limit: 1, sortDirection: 'desc', itemsView: 'notLoaded' });
    return data[0]?.id === turnId && data[0].status === 'completed';
  }
  if (!await latest()) return skipped('stale-turn');

  // 新聊天的宿主标题可能晚于第一轮 Stop。等待期间只观察，不与宿主争写。
  if (!prev && !first.name && first.historyMode === 'paginated') {
    for (const delay of [500, 1000, 1500]) {
      await wait(delay);
      first = await api.read();
      if (!eligible(first, id)) return skipped('not-desktop-root');
      if (first.name) break;
    }
    if (!await latest()) return skipped('stale-turn');
  }
  const baseline = first.name ?? '';
  const lock = () => store.upsertSession(id, { userLocked: true, pendingTitle: null });
  // 写入后应用可能退出，下一次只对完全匹配的待确认值补记成功。
  if (prev?.pendingTitle) {
    const recovered = baseline === prev.pendingTitle && prev.lastAutoTitle !== baseline;
    prev = store.upsertSession(id, {
      pendingTitle: null,
      ...(recovered ? { lastAutoTitle: baseline, autoUpdateCount: (prev.autoUpdateCount ?? 0) + 1 } : {}),
    });
  }
  if (typeof prev?.lastAutoTitle === 'string' && baseline !== prev.lastAutoTitle) {
    lock();
    return skipped('user-edited-locked');
  }

  let stopReason;
  function abort(reason) {
    stopReason = reason;
    throw new Error(reason);
  }

  async function verify() {
    if (!await latest()) abort('stale-turn');
    const fresh = await api.read();
    if (!eligible(fresh, id)) abort('not-desktop-root');
    if ((fresh.name ?? '') !== baseline) {
      lock();
      abort('user-edited-locked');
    }
  }

  const snap = settings();
  if (snap.error) return skipped(snap.errorCode);
  const getConfigState = () => {
    const live = settings();
    if (live.error) return live;
    if (JSON.stringify(live) !== JSON.stringify(snap)) {
      return { exists: true, error: 'configuration changed', errorCode: 'config-changed' };
    }
    return live;
  };

  // 即使首次 Gemini 请求失败，下一轮仍能识别两次尝试之间的手改。
  if (prev?.lastAutoTitle == null) store.upsertSession(id, { lastAutoTitle: baseline });

  const engine = new TitleEngine({
    stateStore: store, nowFn: store.now, getConfigState, getPromptRules: () => snap.prompt,
    async getSummary(config) {
      const summary = await loadSummary(api, turnId, config);
      if (summary) await verify();
      return summary ?? { userTurns: 0 };
    },
    apiClient: {
      isConfigured: () => true,
      async getConversation() {
        await verify();
        return { annotations: { title: baseline } };
      },
      async updateTitle(_, title) {
        if (!validTitle(title)) abort('bad-title');
        // 上游在写入前已做一次 fresh read。接口没有条件更新字段，写后再核实。
        store.upsertSession(id, { pendingTitle: title });
        await api.write(title);
        const fresh = await api.read();
        if (!eligible(fresh, id) || fresh.name !== title) {
          lock();
          abort('write-not-confirmed');
        }
      },
    },
    async generateTitleImpl(config, prompt, deps) {
      const follow = validTitle(prompt.currentTitle);
      const candidate = await generate(config, {
        ...prompt,
        keepMode: follow ? prompt.keepMode : 'none',
        currentTitle: follow ? prompt.currentTitle : '',
      }, { ...deps, validateTitle: validTitle });
      if (candidate.decision !== 'keep' && !validTitle(candidate.title)) abort('bad-title');
      return candidate;
    },
  });
  const result = await engine.processConversation({ conversationId: id, trigger: 'Stop' });
  if (stopReason === 'stale-turn' && store.getSession(id)) {
    // 旧回合发出的请求仍计入预算，但不能让新回合陷入冷却。
    store.upsertSession(id, { lastAttemptAt: prev?.lastAttemptAt ?? 0 });
  }
  if (stopReason) return skipped(stopReason);
  if (result.action === 'updated' || ['same-title', 'follow-kept', 'content-unchanged'].includes(result.reason)) {
    store.upsertSession(id, { lastTurn: turnId, pendingTitle: null });
  }
  return result;
}
