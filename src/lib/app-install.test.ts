import { describe, expect, it } from "vitest";
import { APP_INSTALL_DISMISSED_KEY, dismissAppInstall, shouldSkipAppInstall } from "./app-install";

describe("app install reminders", () => {
  it("remembers Skip and Don't show again across visits", () => {
    const values = new Map<string, string>();
    dismissAppInstall({ setItem: (key, value) => { values.set(key, value); } });
    expect(values.get(APP_INSTALL_DISMISSED_KEY)).toBe("1");
    expect(shouldSkipAppInstall(false, false, values.has(APP_INSTALL_DISMISSED_KEY))).toBe(true);
  });
  it("allows the dashboard link to reopen dismissed install instructions", () => {
    expect(shouldSkipAppInstall(true, false, true)).toBe(false);
  });
  it("skips automatic reminders for installed apps but allows manual access", () => {
    expect(shouldSkipAppInstall(false, true, false)).toBe(true);
    expect(shouldSkipAppInstall(true, true, false)).toBe(false);
  });
  it("shows the first reminder before installation or dismissal", () => {
    expect(shouldSkipAppInstall(false, false, false)).toBe(false);
  });
});