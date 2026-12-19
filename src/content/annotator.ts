import type { Settings } from '../lib/settings';
import { describeLookalike, detectLookalike, type Lookalike } from '../lib/lookalike';
import { extractUrls } from '../lib/url-normalize';
import { ADVISORY_URL, threatLabel, type Verdict } from '../lib/types';

export const verdicts = new Map<string, Verdict>();
let opts = { showSafe: false, guard: true };
export const setOptions = (s: Settings) =>
  (opts = { showSafe: s.showSafeMarkers, guard: s.clickGuard });

const parsed = new WeakMap<Element, { href: string; urls: string[] }>();
function urlsOf(a: Element): string[] {
  const href = a.getAttribute('href') ?? '';
  const c = parsed.get(a);
  if (c?.href === href) return c.urls;
  const urls = extractUrls(href, document.baseURI);
  parsed.set(a, { href, urls });
  return urls;
}

/** The unsafe verdict for a link: its own URL or any redirect target inside it. */
const unsafeOf = (a: Element) =>
  urlsOf(a)
    .map((u) => verdicts.get(u))
    .find((v) => v?.status === 'unsafe');

function mark(a: HTMLElement, want: 'unsafe' | 'lookalike' | 'ok' | '', tip = '') {
  const cur = a.dataset.phishshield ?? '';
  if (cur === want && (!want || a.classList.contains('phishshield-' + want))) return;
  if (!cur) a.dataset.phishshieldTitle = a.getAttribute('title') ?? '';
  a.classList.remove('phishshield-unsafe', 'phishshield-lookalike', 'phishshield-ok');
  if (!want) {
    if (a.dataset.phishshieldTitle) a.setAttribute('title', a.dataset.phishshieldTitle);
    else a.removeAttribute('title');
    delete a.dataset.phishshield;
    delete a.dataset.phishshieldTitle;
    return;
  }
  a.classList.add('phishshield-' + want);
  a.dataset.phishshield = want;
  a.title = tip;
}

const lookalikes = new Map<string, Lookalike | null>();
const lookalikeOf = (a: Element): Lookalike | null => {
  for (const u of urlsOf(a)) {
    if (!lookalikes.has(u)) lookalikes.set(u, detectLookalike(u));
    const l = lookalikes.get(u);
    if (l) return l;
  }
  return null;
};

/** (Re)apply markers to every link; cheap and idempotent, so it also repairs webmail re-renders. */
export function annotate() {
  document.querySelectorAll<HTMLElement>('a[href]').forEach((a) => {
    const vs = urlsOf(a).map((u) => verdicts.get(u));
    const bad = vs.find((v) => v?.status === 'unsafe');
    if (bad)
      return mark(
        a,
        'unsafe',
        `PhishShield: Google Safe Browsing reports this link as ${threatLabel(bad.threatType)}. Advisory provided by Google.`,
      );
    const look = lookalikeOf(a);
    if (look)
      return mark(
        a,
        'lookalike',
        `PhishShield: this domain ${describeLookalike(look)}. Google Safe Browsing has no record of it. Verify before clicking.`,
      );
    const ok = opts.showSafe && vs.length > 0 && vs.every((v) => v?.status === 'no_known_threat');
    mark(a, ok ? 'ok' : '', 'PhishShield: no known threats found by Google Safe Browsing.');
  });
}

// ---- click guard -------------------------------------------------------------------------

let bypass: Element | null = null;

function onClick(e: MouseEvent) {
  if (!opts.guard) return;
  const a = (e.target as Element | null)?.closest?.('a[href], area[href]');
  if (!a || a === bypass) return;
  const bad = unsafeOf(a);
  if (!bad) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  showModal(bad, () => {
    bypass = a;
    (a as HTMLElement).click();
    bypass = null;
  });
}

export function installGuard() {
  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);
}

const MODAL_CSS = `
.backdrop{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font:14px/1.4 system-ui,sans-serif}
.box{background:#fff;color:#202124;max-width:440px;width:calc(100% - 32px);border-radius:8px;padding:20px;box-shadow:0 8px 32px rgba(0,0,0,.4);border-top:6px solid #d93025}
h2{margin:0 0 8px;font-size:18px;color:#d93025}
p{margin:0 0 12px}
code{display:block;word-break:break-all;background:#f1f3f4;padding:6px 8px;border-radius:4px;font-size:12px;margin-bottom:12px}
.row{display:flex;gap:8px;justify-content:flex-end;margin-bottom:10px}
button{font:inherit;padding:8px 14px;border-radius:4px;cursor:pointer;border:1px solid #dadce0;background:#fff;color:#202124}
button.primary{background:#1a73e8;border-color:#1a73e8;color:#fff}
button.danger{color:#d93025}
small a{color:#5f6368}`;

function showModal(v: Verdict, proceed: () => void) {
  document.querySelector('.phishshield-modal-host')?.remove();
  const host = document.createElement('div');
  host.className = 'phishshield-modal-host';
  const root = host.attachShadow({ mode: 'closed' });
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') => {
    const e = document.createElement(tag);
    e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const style = el('style', MODAL_CSS);
  const backdrop = el('div', '', 'backdrop');
  const box = el('div', '', 'box');
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-modal', 'true');
  const close = () => {
    host.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  };
  const back = el('button', 'Go back', 'primary');
  const go = el('button', 'Proceed anyway', 'danger');
  back.onclick = close;
  go.onclick = () => {
    close();
    proceed();
  };
  backdrop.onclick = (e) => e.target === backdrop && close();
  const row = el('div', '', 'row');
  row.append(go, back);
  const small = el('small');
  const adv = el('a', 'Advisory provided by Google');
  adv.href = ADVISORY_URL;
  adv.target = '_blank';
  adv.rel = 'noopener noreferrer';
  small.append(adv);
  box.append(
    el('h2', 'PhishShield warning'),
    el('p', `Google Safe Browsing reports this link as ${threatLabel(v.threatType)}.`),
    el('code', v.url),
    row,
    small,
  );
  backdrop.append(box);
  root.append(style, backdrop);
  document.documentElement.append(host);
  document.addEventListener('keydown', onKey, true);
  back.focus();
}
