import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { HOOK_SYSTEM, cleanHookSentence, hookBrief, proposedHook } from './create-flow';

/** Free for the owner: one short, low-cost AI call writes the hook sentence from the saved breakdown; the template is the fallback. */
export const writeHookSentence = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ analysisId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: analysis } = await context.supabase.from('analyses').select('dna_analysis,evidence').eq('id', data.analysisId).eq('user_id', context.userId).maybeSingle();
    if (!analysis) throw new Error('Post not found.');
    const template = proposedHook(analysis), brief = hookBrief(analysis);
    if (brief.length < 20) return { hook: template, source: 'template' as const };
    try {
      const { streamChatCompletion } = await import('@lovable.dev/ai-gateway');
      const stream = await streamChatCompletion({ model: 'google/gemini-3.1-flash-lite', messages: [{ role: 'system', content: HOOK_SYSTEM }, { role: 'user', content: `Breakdown of the post, in time order:\n${brief}\n\nWrite the one sentence.` }] });
      let text = '';
      for await (const event of stream) { const delta = 'choices' in event ? event.choices[0]?.delta?.content : undefined; if (typeof delta === 'string') text += delta; }
      const hook = cleanHookSentence(text);
      return hook ? { hook, source: 'ai' as const } : { hook: template, source: 'template' as const };
    } catch (e) { console.error('Hook sentence failed:', (e as Error).message); return { hook: template, source: 'template' as const }; }
  });
