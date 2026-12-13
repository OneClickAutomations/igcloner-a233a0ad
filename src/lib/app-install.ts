export const APP_INSTALL_DISMISSED_KEY = "igc-get-app-dismissed";
export const APP_INSTALL_ACCOUNT_KEY = "app_install_dismissed";

export function hasAccountAppDismissal(metadata: Record<string, unknown> = {}): boolean {
  return metadata[APP_INSTALL_ACCOUNT_KEY] === true;
}

export function shouldSkipAppInstall(_manual: boolean, installed: boolean, dismissed: boolean): boolean {
  return installed || dismissed;
}

/** Read after hydration: installed or dismissed visitors never see an install CTA. */
export function isAppInstallHidden(metadata: Record<string, unknown> = {}): boolean {
  if (hasAccountAppDismissal(metadata)) return true;
  if (typeof window === "undefined") return true;
  const installed = window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let dismissed = false;
  try { dismissed = Boolean(localStorage.getItem(APP_INSTALL_DISMISSED_KEY)); } catch {}
  return shouldSkipAppInstall(false, installed, dismissed);
}

export function dismissAppInstall(storage: Pick<Storage, "setItem">): void {
  storage.setItem(APP_INSTALL_DISMISSED_KEY, "1");
}