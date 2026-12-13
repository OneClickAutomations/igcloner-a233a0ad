import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AnalysisResumer } from "@/components/AnalysisResumer";
import { useEffect } from "react";
import { hasAccountAppDismissal, isAppInstallHidden } from "@/lib/app-install";
import { rememberAccountAppDismissal } from "@/lib/app-install-account";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  head: () => ({ links: [{ rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Archivo+Black&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" }] }),
  beforeLoad: async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const { user } = Route.useRouteContext();
  useEffect(() => {
    // Carry earlier browser dismissals and installed-app detection onto the account.
    if (!hasAccountAppDismissal(user.user_metadata) && isAppInstallHidden(user.user_metadata)) {
      void rememberAccountAppDismissal().catch(() => { /* Preserve the local dismissal if offline. */ });
    }
  }, [user.id, user.user_metadata]);
  return (
    <SidebarProvider>
      <AnalysisResumer userId={user.id} />
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <div className="flex flex-1 flex-col min-w-0">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-border bg-background/85 px-3 backdrop-blur lg:px-4">
            <SidebarTrigger
              aria-label="Open menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-foreground shadow-ig hover:bg-accent lg:h-9 lg:w-9"
            />
            <div className="flex items-center gap-2">
              <span className="hidden text-sm font-semibold gradient-text sm:inline">IG Cloner</span>
              <ThemeToggle />
            </div>
          </header>
          <main className="dashboard-screen workspace-screen flex-1 min-w-0">
            <Outlet />
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
