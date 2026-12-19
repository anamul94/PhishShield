import { getSettings, type Settings } from '../lib/settings';
import { extractUrls } from '../lib/url-normalize';
import { isCheckUrlsReply, type CheckUrlsMessage } from '../lib/types';
import { annotate, installGuard, setOptions, verdicts } from './annotator';

const LINK_SELECTOR = 'a[href],area[href],form[action]';
const SKIP_TEXT_IN = 'script,style,textarea,input,noscript';
const TEXT_URL = /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi;
const DEBOUNCE_MS = 500;

const sent = new Set<string>(); // URLs already sent from this page
const pending = new Set<string>();
let settings: Settings;
let timer: ReturnType<typeof setTimeout> | undefined;
let failures = 0;

function add(raw: string | null) {
  if (!raw) return;
  for (const u of extractUrls(raw, document.baseURI)) if (!sent.has(u)) pending.add(u);
}

function scanText(t: Text) {
  const matches = t.data.match(TEXT_URL);
  if (!matches || t.parentElement?.closest(SKIP_TEXT_IN)) return;
  for (const m of matches) {
    const s = m.replace(/[.,;:!?)\]}]+$/, '');
    add(/^www\./i.test(s) ? 'https://' + s : s);
  }
}

function addElement(e: Element) {
  add(e.getAttribute(e.localName === 'form' ? 'action' : 'href'));
}

function collect(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    if (settings.scanPlainText) scanText(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (el.matches(LINK_SELECTOR)) addElement(el);
  el.querySelectorAll(LINK_SELECTOR).forEach(addElement);
  if (settings.scanPlainText) {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) scanText(n as Text);
  }
}

const schedule = () => {
  clearTimeout(timer);
  timer = setTimeout(flush, DEBOUNCE_MS);
};

function rescan() {
  sent.clear();
  collect(document.body);
  schedule();
}

async function flush() {
  const urls = [...pending].filter((u) => !sent.has(u));
  pending.clear();
  if (!urls.length) return annotate();
  urls.forEach((u) => sent.add(u));
  try {
    const msg: CheckUrlsMessage = { type: 'CHECK_URLS', urls };
    const reply: unknown = await chrome.runtime.sendMessage(msg);
    if (!isCheckUrlsReply(reply)) throw new Error('bad reply');
    if (reply.noKey) urls.forEach((u) => sent.delete(u)); // retried once a key is saved
    for (const v of reply.verdicts) verdicts.set(v.url, v);
    failures = 0;
  } catch {
    // Worker was restarted or unreachable: forget these URLs and try again a few times.
    urls.forEach((u) => sent.delete(u));
    if (++failures <= 3) setTimeout(rescan, 5000 * failures);
  }
  annotate();
}

async function init() {
  if (!document.body) return;
  settings = await getSettings();
  setOptions(settings);
  installGuard();

  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'attributes') addElement(m.target as Element);
      else m.addedNodes.forEach(collect);
    }
    schedule();
  }).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['href', 'action'],
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes.settings) return;
    getSettings().then((s) => {
      settings = s;
      setOptions(s);
      rescan();
    });
  });
  chrome.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id === chrome.runtime.id && msg?.type === 'RESCAN') rescan();
  });

  rescan();
}

init();
