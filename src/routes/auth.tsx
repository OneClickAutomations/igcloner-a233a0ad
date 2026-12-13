import { createFileRoute, redirect } from "@tanstack/react-router";
import { AuthPage } from "@/components/AuthPage";
import { supabase } from "@/integrations/supabase/client";
import { appSignInDestination } from "@/lib/app-install-account";

export const Route = createFileRoute("/auth")({
  ssr: false,
  // "Start free" opens the new-account screen; every other entry is for returning users.
  validateSearch: (search: Record<string, unknown>): { mode?: "signup" } =>
    search["mode"] === "signup" ? { mode: "signup" } : {},
  beforeLoad: async () => {
    // This public page only chooses the destination; the protected layout
    // and every private server function still validate the user remotely.
    const { data } = await supabase.auth.getSession();
    if (data.session) throw redirect({ to: appSignInDestination(data.session.user.user_metadata), replace: true });
  },
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Sign In or Create Account — IG Cloner" },
      { name: "description", content: "Sign in to IG Cloner or create a free account to start analyzing Instagram posts and generating original content clones." },
      { property: "og:title", content: "Sign In or Create Account — IG Cloner" },
      { property: "og:description", content: "Sign in to IG Cloner or create a free account to start analyzing Instagram posts and generating original content clones." },
      { property: "og:url", content: "https://www.igcloner.com/auth" },
      { name: "twitter:title", content: "Sign In or Create Account — IG Cloner" },
      { name: "twitter:description", content: "Sign in to IG Cloner or create a free account to start analyzing Instagram posts and generating original content clones." },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "canonical", href: "https://www.igcloner.com/auth" }],
  }),
  component: AuthPage,
});
