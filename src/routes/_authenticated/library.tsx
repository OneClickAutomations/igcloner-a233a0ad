import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { ContentLibrary } from '@/components/ContentLibrary';

export const Route = createFileRoute('/_authenticated/library')({
  validateSearch: z.object({ projectId: z.string().uuid().optional(), tab: z.string().optional() }),
  head: () => ({ meta: [
    { title: 'Library — IG Cloner' },
    { name: 'description', content: 'Everything you are making and have made: in progress, ready, published and scheduled.' },
    { property: 'og:title', content: 'Library — IG Cloner' },
    { property: 'og:description', content: 'Your finished content and platform captions, saved together in IG Cloner.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
    { name: 'robots', content: 'noindex' },
  ] }),
  component: ContentLibrary,
});