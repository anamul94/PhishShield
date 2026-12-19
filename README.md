# PhishShield

A Chrome extension (Manifest V3) that finds every link on the page you're reading, including webmail like Gmail and Outlook Web. It checks each one against the [Google Safe Browsing](https://developers.google.com/safe-browsing) Lookup API v4. Known phishing, malware and unwanted-software links get a red warning marker, and a confirmation prompt appears if you click one.

> **Phase 1: URL checks only.** Attachment scanning, email-level phishing analysis and a backend are planned for later phases (see [Roadmap](#roadmap)).

## Features

- Collects links from `<a>`, `<area>`, form targets and plain-text URLs in the page text.
- Works in webmail: watches for DOM changes, so newly opened emails are scanned without a reload. It also scans inside iframes.
- Unwraps redirect links (Google, Outlook Safe Links, Facebook, generic `?url=` style) and checks both the wrapper and the real target.
- **Lookalike domains:** amber marker for hosts that imitate big brands (`micr0sft.com`, `micros-oft.com`, homoglyphs, `paypal.com.evil.example`). This is a local heuristic, separate from Google's verdict.
- Red marker plus tooltip on unsafe links, and a "Go back / Proceed anyway" click guard.
- Toolbar badge with the unsafe count, and a popup with live scan progress, totals, every extracted link and a "Copy URL" button.
- Batching (500 URLs per request), retries with backoff, and a 10,000-entry LRU cache with TTLs, so revisits are fast.
- Private by design: your own API key, only normalized URLs are sent to Google, and there is no telemetry.

PhishShield never calls a link "safe". Safe Browsing only knows about _known_ threats, so the wording is **"No known threats"**.

## Quick start

```bash
git clone https://github.com/anamul94/PhishShield.git
cd PhishShield
npm install
npm run build
```

Then in Chrome: `chrome://extensions` → turn on **Developer mode** → **Load unpacked** → select the `dist/` folder.

Add your API key in the extension's options page. The [User Guide](docs/USER_GUIDE.md) covers getting a key and everything else.

## Development

```bash
npm test          # unit tests (Vitest)
npm run lint      # ESLint
npm run format    # Prettier
npm run build     # typecheck + bundle to dist/
```

Manual test page: `python3 -m http.server 8000 --directory tests/manual`, then open `http://localhost:8000/test-links.html` (content scripts don't run on `file://`).

## Project layout

```
manifest.json
src/
  background/service-worker.ts   API calls, batching, cache, per-tab results, badge
  content/collector.ts           finds links, watches DOM changes
  content/annotator.ts           markers, tooltips, click guard
  popup/                         per-tab summary
  options/                       API key and settings
  lib/                           url-normalize, safebrowsing client, cache, batcher, settings, types
tests/                           unit tests + manual test page
docs/USER_GUIDE.md
```

## Privacy and limits

- Only normalized URLs go to Google. These are full URLs, query strings included, which is inherent to the Lookup API. No page content, email bodies or identifiers are sent.
- Your API key is stored in `chrome.storage.local` on your machine. It is never in the source or the build.
- The Safe Browsing API is **non-commercial use only**. Commercial use needs Google Web Risk.
- Safe Browsing is not a complete phishing detector. A link with no known threats can still be malicious.

## Roadmap

- **Phase 2:** attachment checks (risky file types, hashes), email-level phishing analysis, and an AWS backend (API Gateway, Lambda and DynamoDB) that hides the API key and shares a cache.
- **Later:** Safe Browsing Update API (local hash prefixes), URLhaus and phishing feeds, domain-age and lookalike-domain checks, Firefox and Edge.

## License

MIT, see [LICENSE](LICENSE). Safe Browsing advisory: <https://developers.google.com/safe-browsing/v4/advisory>
