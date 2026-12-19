import { describeLookalike, detectLookalike } from '../lib/lookalike';
import { getSettings } from '../lib/settings';
import { tabKey, threatLabel, type RescanMessage, type TabState } from '../lib/types';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const short = (url: string) => {
  const s = url.replace(/^https?:\/\//, '');
  return s.length > 48 ? s.slice(0, 47) + '…' : s;
};

async function activeTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

async function render() {
  const [tabId, settings] = await Promise.all([activeTabId(), getSettings()]);
  $('nokey').hidden = !!settings.apiKey;
  const key = tabId === undefined ? '' : tabKey(tabId);
  const state = key
    ? ((await chrome.storage.session.get(key))[key] as TabState | undefined)
    : undefined;
  const all = Object.values(state?.verdicts ?? {});
  const count = (s: string) => all.filter((v) => v.status === s).length;
  const unsafe = all.filter((v) => v.status === 'unsafe');
  const pending = count('pending');
  $('progress').hidden = !pending;
  $<HTMLProgressElement>('bar').max = all.length || 1;
  $<HTMLProgressElement>('bar').value = all.length - pending;
  $('progress-text').textContent =
    `Scanning… ${all.length - pending} of ${all.length} links checked`;
  $('all-summary').textContent = `All extracted links (${all.length})`;
  const LABEL: Record<string, string> = {
    pending: 'Checking…',
    unsafe: 'Unsafe',
    no_known_threat: 'No known threats',
    error: 'Error',
    skipped: 'Skipped',
  };
  const rows = all.slice(0, 300).map((v) => {
    const li = document.createElement('li');
    const st = document.createElement('span');
    st.className = 'st ' + v.status;
    st.textContent = LABEL[v.status];
    const code = document.createElement('code');
    code.textContent = short(v.url);
    code.title = v.url;
    li.append(st, code);
    return li;
  });
  $('all-list').replaceChildren(...rows);

  $('n-found').textContent = String(all.length);
  $('n-checked').textContent = String(unsafe.length + count('no_known_threat'));
  $('n-unsafe').textContent = String(unsafe.length);
  $('n-error').textContent = String(count('error'));
  $('n-skipped').textContent = String(count('skipped'));
  $('none').hidden = !(settings.apiKey && all.length && !pending && !unsafe.length);

  const looks = all.flatMap((v) => {
    const l = v.status === 'unsafe' ? null : detectLookalike(v.url);
    return l ? [{ v, l }] : [];
  });
  $('look').hidden = !looks.length;
  $('look-list').replaceChildren(
    ...looks.map(({ v, l }) => {
      const li = document.createElement('li');
      const tag = document.createElement('span');
      tag.className = 'look';
      tag.textContent = '≈ ' + (l.brand || 'digit swap');
      const code = document.createElement('code');
      code.textContent = short(v.url);
      code.title = `${v.url} (${describeLookalike(l)})`;
      li.append(tag, code);
      return li;
    }),
  );

  const list = $('unsafe-list');
  list.replaceChildren(
    ...unsafe.map((v) => {
      const li = document.createElement('li');
      const threat = document.createElement('span');
      threat.className = 'threat';
      threat.textContent = threatLabel(v.threatType);
      const code = document.createElement('code');
      code.textContent = short(v.url);
      code.title = v.url;
      const copy = document.createElement('button');
      copy.textContent = 'Copy URL';
      copy.onclick = async () => {
        await navigator.clipboard.writeText(v.url);
        copy.textContent = 'Copied';
      };
      li.append(threat, code, copy);
      return li;
    }),
  );
}

$('open-options').onclick = () => chrome.runtime.openOptionsPage();
$('rescan').onclick = async () => {
  const tabId = await activeTabId();
  if (tabId === undefined) return;
  await chrome.storage.session.remove(tabKey(tabId));
  const msg: RescanMessage = { type: 'RESCAN' };
  try {
    await chrome.tabs.sendMessage(tabId, msg);
  } catch {
    // No content script yet (tab was open before install/reload): inject it now via activeTab.
    const target = { tabId, allFrames: true };
    await chrome.scripting
      .insertCSS({ target, files: ['content/content.css'] })
      .catch(() => undefined);
    await chrome.scripting
      .executeScript({ target, files: ['content/collector.js'] })
      .catch(() => undefined);
  }
};
chrome.storage.onChanged.addListener(render);
render();
