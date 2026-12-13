import { afterEach, describe, expect, it, vi } from "vitest";
import { APP_INSTALL_ACCOUNT_KEY, APP_INSTALL_DISMISSED_KEY } from "./app-install";

const { updateUser, pending } = vi.hoisted(() => ({ updateUser: vi.fn(), pending: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { updateUser } } }));
vi.mock("./pending-source-url", () => ({ hasPendingSourceUrl: pending }));
import { appSignInDestination, rememberAccountAppDismissal } from "./app-install-account";

describe("account install preference", () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetAllMocks(); });
  function browser() {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("navigator", {});
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    });
    return values;
  }
  it("offers installation on a first login", () => {
    browser();
    expect(appSignInDestination({})).toBe("/get-app");
  });
  it("sends a dismissed returning user straight to the dashboard", () => {
    browser();
    pending.mockReturnValue(false);
    expect(appSignInDestination({ [APP_INSTALL_ACCOUNT_KEY]: true })).toBe("/dashboard");
  });
  it("preserves a pending post when skipping the install offer", () => {
    browser();
    pending.mockReturnValue(true);
    expect(appSignInDestination({ [APP_INSTALL_ACCOUNT_KEY]: true })).toBe("/app");
  });
  it("saves Don't show again to the account and browser", async () => {
    const values = browser();
    updateUser.mockResolvedValue({ error: null });
    await rememberAccountAppDismissal();
    expect(updateUser).toHaveBeenCalledWith({ data: { app_install_dismissed: true } });
    expect(values.get(APP_INSTALL_DISMISSED_KEY)).toBe("1");
  });
  it("reports a failed account save instead of silently losing the choice", async () => {
    browser();
    updateUser.mockResolvedValue({ error: new Error("Offline") });
    await expect(rememberAccountAppDismissal()).rejects.toThrow("Offline");
  });
});