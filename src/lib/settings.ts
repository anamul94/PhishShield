export interface Settings {
  apiKey: string;
  showSafeMarkers: boolean;
  clickGuard: boolean;
  scanPlainText: boolean;
  allowlist: string[];
  noMatchTtlMin: number;
}

export const DEFAULT_SETTINGS: Settings = {
  apiKey: '',
  showSafeMarkers: false,
  clickGuard: true,
  scanPlainText: true,
  allowlist: [],
  noMatchTtlMin: 30,
};

export async function getSettings(): Promise<Settings> {
  const r = await chrome.storage.local.get('settings');
  return { ...DEFAULT_SETTINGS, ...(r.settings as Partial<Settings> | undefined) };
}

export const saveSettings = (s: Settings) => chrome.storage.local.set({ settings: s });

/** Matches the domain itself and any subdomain. */
export function isAllowlisted(url: string, allowlist: string[]): boolean {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return false;
  }
  return allowlist.some((d) => host === d || host.endsWith('.' + d));
}
