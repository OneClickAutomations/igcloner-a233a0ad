// A post link typed on the public homepage before the visitor had an account.
// It is carried into the studio as a prefilled link only — never as a started (paid) analysis.
const KEY = 'igc-pending-source-url';
const SUPPORTED = /(instagram\.com|facebook\.com|fb\.watch|fb\.com)/i;

export function isCarryableSourceUrl(value: string): boolean {
  return value.length <= 600 && !value.startsWith('/') && SUPPORTED.test(value);
}
export function rememberPendingSourceUrl(value: string): void {
  if (!isCarryableSourceUrl(value)) return;
  try { localStorage.setItem(KEY, value); } catch { /* private mode: the link is simply not carried */ }
}
export function hasPendingSourceUrl(): boolean {
  try { return isCarryableSourceUrl(localStorage.getItem(KEY) ?? ''); } catch { return false; }
}
export function takePendingSourceUrl(): string {
  try {
    const value = localStorage.getItem(KEY) ?? '';
    localStorage.removeItem(KEY);
    return isCarryableSourceUrl(value) ? value : '';
  } catch { return ''; }
}
