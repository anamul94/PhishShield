# PhishShield User Guide

## 1. Install

1. Build it (`npm install && npm run build`) or download a build of the `dist/` folder.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the `dist/` folder.
4. Pin PhishShield from the puzzle-piece menu so the icon and badge stay visible.

After updating the extension, click the reload icon on its card and refresh any open tabs.

## 2. Get a Google Safe Browsing API key

1. Go to the [Google Cloud Console](https://console.cloud.google.com/) and create or pick a project.
2. **APIs & Services → Library**, search for **Safe Browsing API** and click **Enable**.
3. **APIs & Services → Credentials → Create credentials → API key**.
4. Click the new key, under **API restrictions** choose **Restrict key** and select only **Safe Browsing API**. Save.

## 3. Add the key

1. Click the PhishShield icon, then **Open settings** (or right-click the icon → Options).
2. Paste the key and click **Test key**. "Key works" means you're set. A `403` usually means the API isn't enabled or the key restrictions don't match, and `400` means a bad key.
3. Click **Save**.

Without a key, PhishShield makes no requests and the popup asks you to add one.

## 4. Everyday use

- Browse normally. Pages are scanned about half a second after they load and again as new content appears (for example when you open an email in Gmail).
- **Unsafe links** get a red ⚠ after them. Hover for the reason, for example "Google Safe Browsing reports this link as Phishing."
- **Clicking an unsafe link** opens a warning. **Go back** is the default. **Proceed anyway** continues to the link.
- **Amber ⚠ = possible lookalike domain.** The name imitates a known brand, but Google has no record of it. It's a heuristic and can be wrong, so check the address before clicking. These are listed in the popup under "Possible lookalike domains" and don't count toward the badge.
- The **badge** on the toolbar icon shows how many unsafe links are on the current tab.

### The popup

| Item                | Meaning                                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Found / Checked     | links extracted / links with a Safe Browsing answer                                                                 |
| Unsafe              | links Google reports as threats                                                                                     |
| Errors              | links that couldn't be checked (network, quota, bad key). They are **never** shown as "no known threats".           |
| Skipped             | links on your allowlist                                                                                             |
| Progress bar        | shown while a scan is running                                                                                       |
| All extracted links | every link with its status                                                                                          |
| Re-scan page        | clears this tab's results and scans again (it also injects PhishShield if the tab was open before you installed it) |

## 5. Settings

- **Show markers for "no known threats":** adds a subtle grey dot. Off by default.
- **Click guard:** turn the warning prompt on or off.
- **Scan plain-text URLs:** also checks URLs in page text that aren't clickable links.
- **Domain allowlist:** one domain per line. Those domains and their subdomains are never checked.
- **Cache time for "no known threats":** minutes before a clean result is rechecked. Unsafe results use the time Google specifies.
- **Clear cache:** forces fresh checks.

## 6. Try it

Serve the test page and open it:

```bash
python3 -m http.server 8000 --directory tests/manual
# open http://localhost:8000/test-links.html
```

You should see red markers on Google's test phishing, malware and unwanted-software links within about 2 seconds, including the redirect-wrapped ones. A link added after 3 seconds is flagged too.

## 7. Troubleshooting

| Problem                         | Fix                                                                                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Popup shows all zeros           | The tab was open before install. Click **Re-scan page** or reload the tab. Content scripts don't run on `chrome://` pages or `file://` URLs. |
| "Add your API key" banner       | Save a key in Options.                                                                                                                       |
| Errors count is high            | Check the key with **Test key**. Check the API is enabled and your quota in Google Cloud.                                                    |
| Nothing flagged on a real email | Safe Browsing only knows _known_ threats. New phishing sites can be missed.                                                                  |
| Attachment isn't scanned        | Not supported yet. Attachments are planned for phase 2.                                                                                      |

## 8. Privacy

PhishShield sends only the normalized URLs found on the page to Google Safe Browsing, using your own key. It sends no page text, email content or personal identifiers, and it has no analytics. Be aware that URLs from emails can contain personal tokens in their query strings, and those are sent to Google for checking. You can allowlist domains you don't want checked.
