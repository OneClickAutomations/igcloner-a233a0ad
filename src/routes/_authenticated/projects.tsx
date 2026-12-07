import { redirect, createFileRoute } from "@tanstack/react-router";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { ProjectsPage } from "@/components/ProjectsPage";

const projectsSearchSchema = z.object({
  q: fallback(z.string(), "").default(""),
  sort: fallback(z.string(), "recent").default("recent"),
  type: fallback(z.string(), "all").default("all"),
  range: fallback(z.string(), "all").default("all"),
  page: fallback(z.number().int(), 1).default(1),
  perPage: fallback(z.number().int(), 10).default(10),
});

export const Route = createFileRoute("/_authenticated/projects")({
  validateSearch: zodValidator(projectsSearchSchema),
  head: () => ({
    meta: [
      { property: "og:title", content: "Projects — IG Cloner" },
      { property: "og:description", content: "All your IG Cloner content production projects in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { title: "Projects — IG Cloner" },
      { name: "description", content: "All your IG Cloner content production projects in one place." },
      { name: "robots", content: "noindex" },
    ],
  }),
  // Projects now live in Library; the old address keeps working.
  beforeLoad: () => { throw redirect({ to: "/library" }); },
  component: ProjectsPage,
});
