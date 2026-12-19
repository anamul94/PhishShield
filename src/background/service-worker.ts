import { insert, loadCache, lookup, saveCache } from '../lib/cache';
import { createBatcher } from '../lib/batcher';
import { checkUrls } from '../lib/safebrowsing';
import { getSettings, isAllowlisted, type Settings } from '../lib/settings';
import { normalizeUrl } from '../lib/url-normalize';
import {
  isCheckUrlsMessage,
  tabKey,
  type CheckUrlsReply,
  type TabState,
  type Verdict,
} from '../lib/types';

// Serialize read-modify-write on storage; all durable state (cache, tab results) lives in storage,
// so the worker can be killed at any time. Only the 300 ms in-flight batch is in memory.
let chain: Promise<unknown> = Promise.resolve();
const serial = <T>(fn: () => Promise<T>): Promise<T> => {
  const p = chain.then(fn);
  chain = p.catch(() => undefined);
  return p;
};

const batcher = createBatcher<Verdict>(async (urls) => {
  const s = await getSettings();
  const verdicts = await checkUrls(s.apiKey, urls);
  await serial(async () => {
    const store = await loadCache();
    insert(store, verdicts, s.noMatchTtlMin * 60_000, Date.now());
    await saveCache(store);
  });
  return new Map(verdicts.map((v) => [v.url, v]));
});

/** Merge verdicts into the tab's stored state; with `onlyNew`, existing entries are kept. */
const record = (tabId: number, vs: Verdict[], onlyNew = false) =>
  serial(async () => {
    const key = tabKey(tabId);
    const state = ((await chrome.storage.session.get(key))[key] as TabState | undefined) ?? {
      verdicts: {},
    };
    for (const v of vs) {
      if (onlyNew && state.verdicts[v.url]) continue;
      state.verdicts[v.url] = { url: v.url, status: v.status, threatType: v.threatType };
    }
    await chrome.storage.session.set({ [key]: state });
  });

async function handleCheck(tabId: number, rawUrls: string[]): Promise<CheckUrlsReply> {
  const s = await getSettings();
  if (!s.apiKey) return { verdicts: [], noKey: true };
  const urls = [...new Set(rawUrls)].filter((u) => normalizeUrl(u) === u);
  // Show the extracted links in the popup right away, as "pending".
  await record(
    tabId,
    urls.map((url) => ({ url, status: 'pending' as const })),
    true,
  );
  try {
    return await check(tabId, s, urls);
  } catch {
    await record(
      tabId,
      urls.map((url) => ({ url, status: 'error' as const })),
    );
    throw new Error('check failed');
  }
}

async function check(tabId: number, s: Settings, urls: string[]): Promise<CheckUrlsReply> {
  // Only canonical http(s) URLs reach this point (filtered in handleCheck).
  const out = new Map<string, Verdict>();
  const toCheck: string[] = [];
  for (const url of urls) {
    if (isAllowlisted(url, s.allowlist)) out.set(url, { url, status: 'skipped' });
    else toCheck.push(url);
  }

  const hits = await serial(async () => {
    const store = await loadCache();
    const h = lookup(store, toCheck, Date.now());
    if (h.length) await saveCache(store);
    return h;
  });
  hits.forEach((v) => out.set(v.url, v));

  const misses = toCheck.filter((u) => !out.has(u));
  const fresh = await batcher(misses);
  misses.forEach((u, i) => out.set(u, fresh[i] ?? { url: u, status: 'error', reason: 'worker' }));

  await record(tabId, [...out.values()]);
  return { verdicts: [...out.values()] };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = sender.tab?.id;
  if (sender.id !== chrome.runtime.id || tabId === undefined || !isCheckUrlsMessage(msg)) return;
  handleCheck(tabId, msg.urls).then(sendResponse, () => sendResponse({ verdicts: [] }));
  return true;
});

// Badge follows the stored per-tab state, so popup re-scans and tab cleanup update it too.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session') return;
  for (const [key, change] of Object.entries(changes)) {
    if (!key.startsWith('tab:')) continue;
    const tabId = Number(key.slice(4));
    const state = change.newValue as TabState | undefined;
    const n = Object.values(state?.verdicts ?? {}).filter((v) => v.status === 'unsafe').length;
    chrome.action.setBadgeText({ tabId, text: n ? String(n) : '' }).catch(() => undefined);
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#d93025' }).catch(() => undefined);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => chrome.storage.session.remove(tabKey(tabId)));
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.status === 'loading') chrome.storage.session.remove(tabKey(tabId));
});
