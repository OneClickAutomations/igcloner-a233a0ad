export const APP_INSTALL_DISMISSED_KEY = "igc-get-app-dismissed";

export function shouldSkipAppInstall(manual: boolean, installed: boolean, dismissed: boolean): boolean {
  return !manual && (installed || dismissed);
}

export function dismissAppInstall(storage: Pick<Storage, "setItem">): void {
  storage.setItem(APP_INSTALL_DISMISSED_KEY, "1");
}