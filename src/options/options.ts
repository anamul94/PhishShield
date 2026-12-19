import { clearCache } from '../lib/cache';
import { checkUrls } from '../lib/safebrowsing';
import { getSettings, saveSettings, type Settings } from '../lib/settings';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const TEST_URL = 'https://testsafebrowsing.appspot.com/s/malware.html';

function flash(id: string, text: string) {
  $(id).textContent = text;
}

function read(): Settings {
  const ttl = Math.round(Number($<HTMLInputElement>('noMatchTtlMin').value));
  return {
    apiKey: $<HTMLInputElement>('apiKey').value.trim(),
    showSafeMarkers: $<HTMLInputElement>('showSafeMarkers').checked,
    clickGuard: $<HTMLInputElement>('clickGuard').checked,
    scanPlainText: $<HTMLInputElement>('scanPlainText').checked,
    allowlist: $<HTMLTextAreaElement>('allowlist')
      .value.split('\n')
      .map((l) => l.trim().toLowerCase().replace(/^\*\./, ''))
      .filter(Boolean),
    noMatchTtlMin: Math.min(1440, Math.max(1, ttl || 30)),
  };
}

async function load() {
  const s = await getSettings();
  $<HTMLInputElement>('apiKey').value = s.apiKey;
  $<HTMLInputElement>('showSafeMarkers').checked = s.showSafeMarkers;
  $<HTMLInputElement>('clickGuard').checked = s.clickGuard;
  $<HTMLInputElement>('scanPlainText').checked = s.scanPlainText;
  $<HTMLTextAreaElement>('allowlist').value = s.allowlist.join('\n');
  $<HTMLInputElement>('noMatchTtlMin').value = String(s.noMatchTtlMin);
}

$('save').onclick = async () => {
  await saveSettings(read());
  flash('status', 'Saved.');
};
$('clear').onclick = async () => {
  await clearCache();
  flash('status', 'Cache cleared.');
};
$('test').onclick = async () => {
  const key = read().apiKey;
  if (!key) return flash('test-result', 'Enter a key first.');
  flash('test-result', 'Testing…');
  const [v] = await checkUrls(key, [TEST_URL]);
  flash(
    'test-result',
    v.status === 'unsafe'
      ? 'Key works (test URL flagged as expected).'
      : v.status === 'no_known_threat'
        ? 'Key accepted, but the test URL was not flagged.'
        : `Key test failed (${v.reason}). 400/403: bad key, API not enabled, or key restrictions.`,
  );
};
load();
