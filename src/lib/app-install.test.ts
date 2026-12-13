import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_INSTALL_ACCOUNT_KEY, APP_INSTALL_DISMISSED_KEY, dismissAppInstall, hasAccountAppDismissal, isAppInstallHidden, shouldSkipAppInstall } from "./app-install";

describe("app install reminders", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("remembers Skip and Don't show again across visits", () => {
    const values = new Map<string, string>();
    dismissAppInstall({ setItem: (key, value) => { values.set(key, value); } });
    expect(values.get(APP_INSTALL_DISMISSED_KEY)).toBe("1");
    expect(shouldSkipAppInstall(false, false, values.has(APP_INSTALL_DISMISSED_KEY))).toBe(true);
  });
  it("never reopens dismissed install instructions, even through a manual link", () => {
    expect(shouldSkipAppInstall(true, false, true)).toBe(true);
  });
  it("skips both automatic and manual reminders for installed apps", () => {
    expect(shouldSkipAppInstall(false, true, false)).toBe(true);
    expect(shouldSkipAppInstall(true, true, false)).toBe(true);
  });
  it("shows the first reminder before installation or dismissal", () => {
    expect(shouldSkipAppInstall(false, false, false)).toBe(false);
  });
  it("keeps a returning user's reminder hidden on a browser with no saved dismissal", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("localStorage", { getItem: () => null });
    expect(isAppInstallHidden({ [APP_INSTALL_ACCOUNT_KEY]: true })).toBe(true);
  });
  it("does not treat an unset account choice as a dismissal for a new user", () => {
    expect(hasAccountAppDismissal({})).toBe(false);
    expect(hasAccountAppDismissal({ [APP_INSTALL_ACCOUNT_KEY]: false })).toBe(false);
  });
  it("hides the dashboard CTA when dismissal is saved", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("localStorage", { getItem: (key: string) => key === APP_INSTALL_DISMISSED_KEY ? "1" : null });
    expect(isAppInstallHidden()).toBe(true);
  });
  it("hides the dashboard CTA inside the installed app", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("localStorage", { getItem: () => null });
    expect(isAppInstallHidden()).toBe(true);
  });
  it("hides the dashboard CTA in an installed iOS app", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("navigator", { standalone: true });
    vi.stubGlobal("localStorage", { getItem: () => null });
    expect(isAppInstallHidden()).toBe(true);
  });
  it("keeps the dashboard link available to visitors who have not dismissed or installed", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("localStorage", { getItem: () => null });
    expect(isAppInstallHidden()).toBe(false);
  });
});