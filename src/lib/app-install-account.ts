import { supabase } from "@/integrations/supabase/client";
import { APP_INSTALL_ACCOUNT_KEY, dismissAppInstall, isAppInstallHidden } from "./app-install";
import { hasPendingSourceUrl } from "./pending-source-url";

/** Account metadata is a non-security preference; local storage preserves old dismissals. */
export function appSignInDestination(metadata: Record<string, unknown> = {}): "/get-app" | "/app" | "/dashboard" {
  if (!isAppInstallHidden(metadata)) return "/get-app";
  return hasPendingSourceUrl() ? "/app" : "/dashboard";
}

export async function rememberAccountAppDismissal(): Promise<void> {
  try { dismissAppInstall(localStorage); } catch { /* The account preference still works without browser storage. */ }
  const { error } = await supabase.auth.updateUser({ data: { [APP_INSTALL_ACCOUNT_KEY]: true } });
  if (error) throw error;
}