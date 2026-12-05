import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/components/LandingPage";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "IG Cloner — Steal The Strategy. Not The Content." },
      { name: "description", content: "Analyze Instagram and Facebook inspiration, find fresh ideas, create original images, Reels and carousels, and publish with IG Cloner." },
      { property: "og:title", content: "IG Cloner — Steal The Strategy. Not The Content." },
      { property: "og:description", content: "Analyze Instagram and Facebook inspiration, find fresh ideas, create original images, Reels and carousels, and publish with IG Cloner." },
      { property: "og:url", content: "https://www.igcloner.com/" },
      { name: "twitter:title", content: "IG Cloner — Steal The Strategy. Not The Content." },
      { name: "twitter:description", content: "Analyze Instagram and Facebook inspiration, find fresh ideas, create original images, Reels and carousels, and publish with IG Cloner." },
    ],
    links: [
      { rel: "canonical", href: "https://www.igcloner.com/" },
    ],
  }),
  component: LandingPage,
});
