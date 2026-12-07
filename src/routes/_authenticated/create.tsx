import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { CreateFlow } from '@/components/CreateFlow';

export const Route = createFileRoute('/_authenticated/create')({
  validateSearch: z.object({
    draftId: z.string().uuid().optional(),
    analysisId: z.string().uuid().optional(),
    projectId: z.string().uuid().optional(),
    ideaId: z.string().uuid().optional(),
    url: z.string().max(600).optional(),
    kind: z.string().optional(),
    connected: z.coerce.boolean().optional(),
  }),
  head: () => ({
    meta: [
      { title: 'Create — IG Cloner' },
      { name: 'description', content: 'Go from a post link to a published reel, carousel or image in one guided flow.' },
      { property: 'og:title', content: 'Create — IG Cloner' },
      { property: 'og:description', content: 'Paste a link, confirm what makes it work, make it yours, then publish.' },
      { property: 'og:type', content: 'website' },
      { name: 'twitter:card', content: 'summary_large_image' },
      { name: 'robots', content: 'noindex' },
    ],
  }),
  component: CreateFlow,
});
