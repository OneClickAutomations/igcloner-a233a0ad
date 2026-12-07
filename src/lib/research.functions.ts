import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { normalizeIntelPost, groundIntelReport, validateIntelIdeas, deriveHashtagQueries, dedupePostsByShortCode, sampleConfidence, isWithinReuseWindow, computeIdeaConfidence, toPromptPost, IDEAS_PER_BATCH, IDEAS_PER_CATEGORY, MAX_IDEAS_PER_REPORT } from "@/lib/intel-analytics";
import { SAMPLING, COMPETITOR_WINDOW_DAYS, NICHE_WINDOW_DAYS, COMPETITOR_RELAX_MIN_POSTS, COMPETITOR_RELAX_LIMIT, NICHE_FILTER_MIN_POSTS, cutoffDate, filterPostsByCutoff, type CutoffMeta } from "@/lib/research-sampling";
import { generateIntelJson } from "@/lib/intel-ai.server";
import { ACTION_COSTS, InsufficientCreditsError } from "@/lib/credits";
import { debitCredits, refundCredits } from "@/lib/credits.server";
import { assertSampleSurvivedFiltering } from "@/lib/research-invariants";
import { RESEARCH_KEY_MESSAGE, isDataKeyFailure } from "@/lib/create-flow";

// ─────────────────────────────────────────────────────────────────────
// Content Intelligence Engine — Research module (Phase 1)
// One shared research/DNA pipeline reused by Campaign Planner, Studio,
// Publishing, and Analyze. Never re-analyze what a report already answers.
// ─────────────────────────────────────────────────────────────────────

function parseJsonish<T = any>(text: string): T {
  const cleaned = text.replace(/```json\s*/gi, "").replace(/```\s*/g, "").trim();
  const start = cleaned.search(/[\{\[]/);
  if (start === -1) throw new Error("AI returned no JSON");
  const openChar = cleaned[start];
  const closeChar = openChar === "[" ? "]" : "}";
  const end = cleaned.lastIndexOf(closeChar);
  const candidate = end > start ? cleaned.slice(start, end + 1) : cleaned.slice(start);
  try {
    return JSON.parse(candidate);
  } catch {
    return JSON.parse(candidate.replace(/,\s*}/g, "}").replace(/,\s*]/g, "]"));
  }
}

async function apifyRun(actor: string, input: unknown, token: string): Promise<any[]> {
  if (!token) { console.error("[scrape] platform token missing"); throw new Error("We couldn't reach Instagram right now. Please try again in a few minutes."); }
  const url = `https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?token=${token}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const text = await res.text();
    console.error("[Apify]", actor, res.status, text.slice(0, 300));
    throw Object.assign(new Error("We couldn't reach Instagram right now. Please try again in a few minutes."), { status: res.status });
  }
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

// Real sample provenance, stored on the report so the UI and the AI both see it.
function buildSampleMeta(posts: any[], sources: string[], cutoff: CutoffMeta) {
  const times = posts
    .map((p) => new Date(p.timestamp).getTime())
    .filter(Number.isFinite)
    .sort((a, b) => a - b);
  return {
    sampleSize: posts.length,
    sources,
    collectedAt: new Date().toISOString(),
    dateRange: times.length
      ? { earliest: new Date(times[0]).toISOString(), latest: new Date(times[times.length - 1]).toISOString() }
      : null,
    cutoff,
  };
}

async function collectSignals(mode: "niche" | "competitor" | "topic", subject: string, token: string) {
  if (mode === "competitor") {
    // Handle the handle: strip @ / URL fragments.
    const handle = subject.replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/^@/, "").split(/[/?]/)[0].trim();
    const profiles = await apifyRun("apify~instagram-profile-scraper", { usernames: [handle] }, token);
    const profile = profiles?.[0] ?? null;
    // Recency cutoff: a concrete UTC date passed to the actor AND enforced
    // in code. The actor docs warn pinned posts may leak through the filter,
    // and say nothing about how it interacts with resultsLimit — the code
    // filter is the safety net for both.
    const cutoff = cutoffDate(COMPETITOR_WINDOW_DAYS);
    const cfg = SAMPLING.standard;
    // Always run the posts scrape and merge with whatever latestPosts
    // returned — 12 posts cannot support the precision this report claims.
    let postsCall: any[] = [];
    if (profile && !profile.private) {
      postsCall = await apifyRun("apify~instagram-scraper", { directUrls: [`https://www.instagram.com/${handle}/`], resultsType: "posts", resultsLimit: cfg.competitorPosts, onlyPostsNewerThan: cutoff }, token);
    }
    let merged = dedupePostsByShortCode([...(profile?.latestPosts ?? []), ...postsCall]);
    const filter = filterPostsByCutoff(merged, cutoff);
    let relaxed = false;
    // Relax rule: a weekly poster must not be stuck with a tiny sample.
    // ONE fallback scrape, no cutoff, smaller limit — then dedupe again.
    // When it fires, the cutoff is ABANDONED and the older posts are kept:
    // re-filtering the fallback would discard the very posts it was paid
    // for (observed live: an infrequent poster ended with 0 posts).
    if (profile && !profile.private && filter.kept.length < COMPETITOR_RELAX_MIN_POSTS) {
      const fallback = await apifyRun("apify~instagram-scraper", { directUrls: [`https://www.instagram.com/${handle}/`], resultsType: "posts", resultsLimit: COMPETITOR_RELAX_LIMIT }, token);
      merged = dedupePostsByShortCode([...merged, ...fallback]);
      relaxed = true;
    }
    const finalMerged = relaxed ? merged : filter.kept;
    const scrapedUsable = merged.filter((p: any) => !p.error && (p.caption != null || p.type != null)).length;
    const posts = finalMerged.filter((p: any) => !p.error && (p.caption != null || p.type != null)).map(normalizeIntelPost);
    const cutoffMeta: CutoffMeta = {
      date: cutoff,
      windowDays: COMPETITOR_WINDOW_DAYS,
      appliedAt: relaxed ? "none" : "both",
      relaxed,
      skipped: false,
      droppedStale: relaxed ? 0 : filter.droppedStale,
    };
    return {
      subject: handle,
      profile: profile
        ? {
            username: profile.username,
            fullName: profile.fullName,
            biography: profile.biography,
            followersCount: profile.followersCount,
            followingCount: profile.followingCount ?? profile.followsCount,
            postsCount: profile.postsCount,
            verified: profile.verified,
            isBusinessAccount: profile.isBusinessAccount ?? false,
            businessCategoryName: profile.businessCategoryName,
            externalUrl: profile.externalUrl,
            language: profile.language ?? null,
          }
        : null,
      posts,
      ...buildSampleMeta(posts, [`@${handle}`], cutoffMeta),
      scrapedUsable,
    };
  }

  // Niche / topic — up to 3 derived hashtags, merged + deduped. The hashtag
  // actor has NO date filter, so recency is enforced in code only — and only
  // when it leaves enough posts, so a sparse hashtag is never filtered to
  // nothing.
  const cfg = SAMPLING.standard;
  const tags = deriveHashtagQueries(subject).slice(0, cfg.nicheTagCount);
  const items = tags.length
    ? await apifyRun("apify~instagram-hashtag-scraper", { hashtags: tags, resultsLimit: cfg.nichePerTag }, token)
    : [];
  const merged = dedupePostsByShortCode(items.flatMap(item => Array.isArray(item.latestPosts) ? item.latestPosts : [item]));
  const cutoff = cutoffDate(NICHE_WINDOW_DAYS);
  const filter = filterPostsByCutoff(merged, cutoff);
  const applyFilter = filter.kept.length >= NICHE_FILTER_MIN_POSTS;
  const finalPosts = applyFilter ? filter.kept : merged;
  const cutoffMeta: CutoffMeta = {
    date: applyFilter ? cutoff : null,
    windowDays: NICHE_WINDOW_DAYS,
    appliedAt: applyFilter ? "code" : "none",
    relaxed: false,
    skipped: !applyFilter,
    droppedStale: applyFilter ? filter.droppedStale : 0,
    ...(applyFilter ? {} : { skippedReason: `Filtering to the last ${NICHE_WINDOW_DAYS} days would leave only ${filter.kept.length} posts, so older posts were kept.` }),
  };
  const posts = finalPosts.filter(p => p.caption != null || p.type != null).map(normalizeIntelPost);
  const scrapedUsable = merged.filter((p: any) => !p.error && (p.caption != null || p.type != null)).length;
  return { subject, profile: null, posts, ...buildSampleMeta(posts, tags.map((t) => `#${t}`), cutoffMeta), scrapedUsable };
}

async function generateDnaReport(mode: string, subject: string, signals: any) {

  const posts: any[] = Array.isArray(signals?.posts) ? signals.posts : [];
  const profile = signals?.profile ?? null;
  const postsAnalyzed = posts.length;
  const confidence = sampleConfidence(postsAnalyzed);
  const dateRange = signals?.dateRange ?? null;

  const system = `You are IG Cloner's senior content intelligence analyst.
You receive raw Instagram scrape data and produce a complete, precise intelligence report.
You NEVER fabricate data. If a field is genuinely unavailable, say "Not available" — but NEVER
return 0% for calculated fields when post data exists to calculate from.

CRITICAL DATA RULES:
1. Content pillar percentages MUST be calculated from the actual posts array below
2. Engagement rate MUST be calculated: ((totalLikes + totalComments) / postsAnalyzed) / followerCount * 100
3. Best posting times MUST be derived from timestamps of highest-performing posts (UTC)
4. Every hook pattern MUST be extracted from ACTUAL caption opening lines, quoted verbatim — never invented
5. Content format distribution MUST be counted from actual post types in the data
6. Return ONLY valid JSON. No markdown fences, no explanation.

SAMPLE HONESTY RULES:
7. When sample confidence is "low" or "very low", phrase pillar and format findings as observed tendencies in the sampled posts — never as the account's strategy.
8. Never assert posting-time recommendations from fewer than 10 timestamped posts; say "Not available" instead.`;

  const user = `SUBJECT: ${subject} (mode: ${mode})
PROFILE: ${JSON.stringify(profile)}
POSTS ANALYZED: ${postsAnalyzed}
SAMPLE CONFIDENCE: ${confidence}
SAMPLE DATE RANGE: ${dateRange ? `${dateRange.earliest} to ${dateRange.latest}` : "Not available"}
POSTS DATA:
${JSON.stringify(posts.map(toPromptPost))}

Return a single JSON object with BOTH the detailed schema AND the compact legacy keys used by the UI.
Schema:
{
  "profileSummary": { "username": string, "displayName": string, "bio": string, "followerCount": number, "followingCount": number, "totalPosts": number, "postsAnalyzed": number, "isVerified": boolean, "isBusinessAccount": boolean, "businessCategory": string, "externalUrl": string },
  "performanceMetrics": {
    "engagementRate": "X.XX%",
    "engagementRateFormula": "((totalLikes + totalComments) / postsAnalyzed) / followerCount * 100",
    "avgLikesPerPost": number,
    "avgCommentsPerPost": number,
    "avgViewsPerReel": number,
    "totalLikesAnalyzed": number,
    "totalCommentsAnalyzed": number,
    "highestLikedPost": { "likes": number, "captionExcerpt": string, "postType": string, "url": string },
    "highestCommentedPost": { "comments": number, "captionExcerpt": string, "postType": string, "url": string },
    "engagementBenchmark": "above average" | "average" | "below average",
    "viralPostCount": number,
    "viralThreshold": "posts with 3x or more avg engagement"
  },
  "contentFormatDistribution": { "imagePercent": number, "reelPercent": number, "carouselPercent": number, "dominantFormat": string, "formatInsight": string },
  "postingStrategy": { "frequency": string, "consistencyScore": number, "bestPerformingDays": [string], "bestPerformingTimes": [string], "postingPatternInsight": string },
  "hookAnalysis": {
    "dominantHookTypes": [string],
    "provenHooks": [{ "postIndex": number, "hookType": string, "actualOpeningLine": string, "engagementOnThisPost": number, "whyItWorked": string }],
    "captionLengthPattern": string,
    "captionStructure": string,
    "ctaPatterns": [string],
    "emojiUsagePattern": string,
    "hashtagStrategy": string
  },
  "audienceIntelligence": { "primaryAudience": string, "audienceLanguage": string, "communitySignals": [string], "painPointsAddressed": [string], "desiresAddressed": [string], "psychographics": string },
  "competitivePosition": { "nicheStrengths": [string], "contentGaps": [string], "opportunityScore": number, "opportunityReasoning": string, "competitionLevel": "low"|"medium"|"high"|"very high", "differentiationPotential": string },
  "visualStyleAnalysis": { "colorPaletteObserved": string, "editingStyle": string, "textOverlayUsage": string, "thumbnailPattern": string, "brandingConsistency": string },

  "executiveSummary": string,
  "opportunityScore": number,
  "audienceProfile": { "who": string, "desires": [string], "painPoints": [string], "psychographics": string },
  "contentPillars": [{ "name": string, "postIndices": [number], "share": number, "description": string, "avgEngagement": string, "topPerformingExample": string }],
  "topTopics": [{ "topic": string, "why": string }],
  "commonHooks": [{ "pattern": string, "example": string }],
  "captionStructure": { "typicalLength": string, "tone": string, "openingStyle": string, "ctaStyle": string },
  "thumbnailPatterns": string,
  "visualStyle": { "palette": string, "composition": string, "textOverlay": string, "editStyle": string },
  "postingFrequency": string,
  "postingTimes": string,
  "engagementTrends": string,
  "mostShared": string,
  "mostSaved": string,
  "ctaPatterns": [string],
  "brandVoice": string,
  "storytellingStyle": string,
  "growthOpportunities": [string],
  "weaknesses": [string],
  "missedOpportunities": [string],
  "competitiveAdvantages": [string]
}

ADDITIONAL REQUIRED STRATEGY KEYS:
"opportunityActions": [{"title": string, "problem": string, "action": string}] (4 specific gaps; label inferred gaps as hypotheses, never claim competitor comparison without competitor data)
"thirtyDayPlan": [{"week": number, "title": string, "actions": [string]}] (4 weeks, 4 specific action items each grounded in source captions, hooks and gaps)
"hashtagTiers": {"broad": [string], "niche": [string], "community": [string], "recommendation": string} (only actual hashtag tokens from scraped posts, or explicitly label suggested tags in limited mode; volumes are Not available)

IMPORTANT:
- Assign EVERY postIndex to exactly one natural content pillar using postIndices. Never repeat or skip indices. Do not calculate percentages without assignments.
- Hook evidence MUST include a real postIndex. Quote its exact first nonempty caption line.
- Missing likes/comments/followers are null, not zero. Unknown visual features are Not available: this request supplies text, not images.
- Account age, saves, shares and external niche benchmarks are Not available unless supplied.
- No posts: all post metrics are null/Not available, no provenHooks or contentPillars. Interpret bio only, label audience and gap claims as inferences.
- "contentPillars" MUST sum to ~100 and MUST be derived from the actual captions. Do NOT return 0% for real pillars.
- If posts array is empty, still return the JSON but set pillars to [] and mark performanceMetrics numeric fields to 0.
- Legacy compact keys (executiveSummary, audienceProfile, contentPillars, commonHooks, captionStructure, etc.) MUST be filled and stay consistent with the detailed ones.`;

  // The full DNA schema plus legacy keys can exceed 24k tokens on larger
  // samples; 32k matches the ideas call and keeps retries worthwhile.
  const dna = groundIntelReport(await generateIntelJson(system, user, { maxTokens: 32000 }), signals);
  const score =
    Number(dna?.opportunityScore ?? dna?.competitivePosition?.opportunityScore ?? 0) || 0;
  return { dna, score, postsAnalyzed };
}

// ══════════════════════════════════════════════════════════════════════
// Public server functions
// ══════════════════════════════════════════════════════════════════════

const CreateInput = z.object({
  mode: z.enum(["niche", "competitor", "topic"]),
  subject: z.string().min(1).max(200),
  forceRefresh: z.boolean().optional(),
});

export const createResearchReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CreateInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await supabase
      .from("research_reports")
      .insert({ user_id: userId, mode: data.mode, subject: data.subject, status: "scraping", last_progress_at: new Date().toISOString() })
      .select("id")
      .single();
    if (error || !row) throw new Error(error?.message ?? "Failed to create report");

    // Set when credits were debited for a fresh scrape, so the catch block
    // can refund them if the paid work fails. Cache hits stay at 0.
    let debitedCredits = 0;
    // Every charge gets a fresh attempt id so each failed attempt can be
    // refunded exactly once, independently of other attempts on this report.
    let attemptId: string | null = null;
    try {
      // Reuse a scrape this user already paid for: same mode + subject
      // (trimmed, case-insensitive), non-empty raw_data, within 12 hours.
      // Scoped to user_id so samples never leak across accounts.
      let signals: any = null;
      if (!data.forceRefresh) {
        const { data: candidates } = await supabase
          .from("research_reports")
          .select("id, raw_data, created_at, status")
          .eq("user_id", userId)
          .eq("mode", data.mode)
          .ilike("subject", data.subject.trim())
          .not("raw_data", "is", null)
          .order("created_at", { ascending: false })
          .limit(5);
        const reusable = (candidates ?? []).find(
          (c: any) => c.id !== row.id
            && Array.isArray(c.raw_data?.posts)
            // A failed run with no posts is not a sample worth reusing (e.g. the
            // cutoff bug's empty report); a failed run WITH posts still is.
            && !(c.status === "failed" && c.raw_data.posts.length === 0)
            && isWithinReuseWindow(c.created_at),
        );
        if (reusable) {
          const rawData = reusable.raw_data as any;
          signals = {
            ...rawData,
            sampleReuse: {
              reusedFromReportId: reusable.id,
              originalCollectedAt: rawData.collectedAt ?? reusable.created_at,
            },
          };
        }
      }

      if (!signals) {
        // Cache miss — this run pays for a fresh scrape. Debit atomically
        // before any paid external call; refunded below if the work fails.
        // The pending attempt is recorded on the row so the stale-run sweep
        // refunds exactly this attempt's charge.
        attemptId = crypto.randomUUID();
        await supabase
          .from("research_reports")
          .update({ pending_attempt_id: attemptId, pending_charge_amount: ACTION_COSTS.report })
          .eq("id", row.id);
        await debitCredits(userId, ACTION_COSTS.report, "debit_report", "research_report", row.id, attemptId);
        debitedCredits = ACTION_COSTS.report;
        const { data: keyRow } = await supabase.from("user_api_keys").select("encrypted_key, status").eq("user_id", userId).eq("provider", "apify").maybeSingle();
        let apifyToken = process.env.APIFY_TOKEN;
        if (keyRow?.encrypted_key && keyRow.status !== "invalid") {
          const { decryptApiKey } = await import("@/lib/encryption.server");
          apifyToken = decryptApiKey(keyRow.encrypted_key);
        }
        if (!apifyToken) { console.error("[research] platform token missing"); throw Object.assign(new Error("Instagram data connection missing"), { status: 401 }); }
        const { scrapedUsable, ...collected } = await collectSignals(data.mode, data.subject, apifyToken);
        signals = collected;
        // Posts came back but filtering ate all of them: a bug, not a result.
        // The genuine profile-only case (actor returned nothing) passes.
        assertSampleSurvivedFiltering(scrapedUsable, Array.isArray(signals.posts) ? signals.posts.length : 0);
      }
      const postsCount = Array.isArray(signals?.posts) ? signals.posts.length : 0;
      const limited = postsCount === 0;
      const toAnalyzing = {
          raw_data: signals,
          posts_analyzed: postsCount,
          limited_data: limited,
          limited_data_reason: limited
            ? "This account's posts could not be scraped. Profile intelligence is based on bio and public profile data only."
            : null,
      };
      // Conditional on still being in-flight: if the sweep already failed
      // and refunded this row, keep the collected data but not the status.
      const { data: advanced } = await supabase
        .from("research_reports")
        .update({ ...toAnalyzing, status: "analyzing", last_progress_at: new Date().toISOString() })
        .eq("id", row.id)
        .eq("status", "scraping")
        .select("id");
      if (!advanced?.length) {
        await supabase.from("research_reports").update(toAnalyzing).eq("id", row.id);
        console.warn("[research] report was swept during scraping; kept data, status stays failed", row.id);
        return { id: row.id };
      }

      const { dna, score } = await generateDnaReport(data.mode, data.subject, signals);
      const { data: finished } = await supabase
        .from("research_reports")
        .update({ status: "ready", dna_report: dna, opportunity_score: score, last_progress_at: new Date().toISOString() })
        .eq("id", row.id)
        .eq("status", "analyzing")
        .select("id");
      if (!finished?.length) {
        await supabase.from("research_reports").update({ dna_report: dna, opportunity_score: score }).eq("id", row.id);
        console.warn("[research] report was swept during analysis; kept DNA, status stays failed", row.id);
        return { id: row.id };
      }

      // Clear the pending charge markers — the run finished, so the sweep
      // must not refund it later.
      if (attemptId) {
        await supabase
          .from("research_reports")
          .update({ pending_attempt_id: null, pending_charge_amount: null })
          .eq("id", row.id);
      }

      // Auto-register competitor into watchlist for the Dashboard widget.
      if (data.mode === "competitor") {
        await supabase
          .from("competitor_watchlist")
          .upsert(
            { user_id: userId, handle: signals.subject, platform: "instagram", last_report_id: row.id },
            { onConflict: "user_id,platform,handle" },
          );
      }
      return { id: row.id };
    } catch (e) {
      // A user must never pay for a failed scrape or AI call. The refund is
      // idempotent per attempt id, so a retry storm cannot mint credits.
      if (debitedCredits > 0 && attemptId) {
        await refundCredits(userId, debitedCredits, "research_report", row.id, attemptId);
      }
      if (attemptId) {
        await supabase
          .from("research_reports")
          .update({ pending_attempt_id: null, pending_charge_amount: null })
          .eq("id", row.id);
      }
      if (e instanceof InsufficientCreditsError) {
        await supabase
          .from("research_reports")
          .update({ status: "failed", error_message: "Insufficient credits" })
          .eq("id", row.id);
        throw e;
      }
      const raw = e instanceof Error ? e.message : String(e);
      // A rejected data connection (bad or exhausted key) is the one case with a clear fix, so say it.
      const msg = isDataKeyFailure((e as { status?: unknown })?.status) ? RESEARCH_KEY_MESSAGE : /apify|api key|token|scraper/i.test(raw) ? "We couldn't reach Instagram right now. Please try again in a few minutes. No credits were taken." : raw;
      if (msg !== raw) console.error("[research] hidden provider error:", raw);
      await supabase
        .from("research_reports")
        .update({ status: "failed", error_message: msg })
        .eq("id", row.id);
      throw new Error(msg);
    }
  });

// Re-run only the AI analysis on data already scraped — no new Apify call,
// so a failed analysis never re-charges for the same sample.
export const retryResearchAnalysis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: report, error } = await supabase
      .from("research_reports")
      .select("id, mode, subject, raw_data")
      .eq("id", data.id)
      .eq("user_id", userId)
      .single();
    if (error || !report) throw new Error("Report not found");
    const signals = report.raw_data as any;
    if (!signals || !Array.isArray(signals.posts)) {
      throw new Error("This report has no scraped data to retry with — run a fresh report instead.");
    }
    // Retry reuses the existing scrape — cheaper than a fresh report, but
    // still a paid AI call. Debit atomically BEFORE touching status, so an
    // insufficient-balance error leaves the report "failed" and retryable.
    const attemptId = crypto.randomUUID();
    await debitCredits(userId, ACTION_COSTS.retry, "debit_retry", "research_report", report.id, attemptId);
    await supabase
      .from("research_reports")
      .update({
        status: "analyzing",
        error_message: null,
        last_progress_at: new Date().toISOString(),
        pending_attempt_id: attemptId,
        pending_charge_amount: ACTION_COSTS.retry,
      })
      .eq("id", report.id);
    try {
      const { dna, score } = await generateDnaReport(report.mode, report.subject, signals);
      const { data: finished } = await supabase
        .from("research_reports")
        .update({ status: "ready", dna_report: dna, opportunity_score: score, last_progress_at: new Date().toISOString() })
        .eq("id", report.id)
        .eq("status", "analyzing")
        .select("id");
      if (!finished?.length) {
        await supabase.from("research_reports").update({ dna_report: dna, opportunity_score: score }).eq("id", report.id);
        console.warn("[research] retry was swept during analysis; kept DNA, status stays failed", report.id);
      }
      await supabase
        .from("research_reports")
        .update({ pending_attempt_id: null, pending_charge_amount: null })
        .eq("id", report.id);
      return { id: report.id };
    } catch (e) {
      await refundCredits(userId, ACTION_COSTS.retry, "research_report", report.id, attemptId);
      const msg = e instanceof Error ? e.message : String(e);
      await supabase.from("research_reports").update({ status: "failed", error_message: msg, pending_attempt_id: null, pending_charge_amount: null }).eq("id", report.id);
      throw new Error(msg);
    }
  });

export const listResearchReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Lazy self-heal: fail + refund this user's stale in-flight runs. Uses
    // the partial in-flight index, so it touches only scraping/analyzing rows.
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      await supabaseAdmin.rpc("sweep_stale_research_reports", { p_user_id: context.userId });
    } catch (e) {
      console.error("[research] lazy sweep failed", e);
    }
    const { data, error } = await context.supabase
      .from("research_reports")
      .select("id, mode, subject, status, opportunity_score, is_saved, error_message, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return { reports: data ?? [] };
  });

const IdInput = z.object({ id: z.string().uuid() });

export const getResearchReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: report, error } = await context.supabase
      .from("research_reports")
      .select("*")
      .eq("id", data.id)
      .single();
    if (error) throw new Error(error.message);
    const { data: ideas } = await context.supabase
      .from("content_ideas")
      .select("*")
      .eq("research_report_id", data.id)
      .order("confidence_score", { ascending: false });
    const raw = report.raw_data as any;
    const grounded = raw?.posts ? groundIntelReport(report.dna_report ?? {}, raw) : report.dna_report;
    return { report: { ...report, dna_report: grounded, limited_data: raw?.posts ? raw.posts.length === 0 : report.limited_data }, ideas: ideas ?? [] };
  });

export const toggleSaveResearch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: cur } = await context.supabase
      .from("research_reports")
      .select("is_saved")
      .eq("id", data.id)
      .single();
    const next = !cur?.is_saved;
    await context.supabase.from("research_reports").update({ is_saved: next }).eq("id", data.id);
    return { is_saved: next };
  });

export const deleteResearchReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("research_reports").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ── Content Opportunity Engine — batches of 25 ranked ideas per report ──

export const generateContentIdeas = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), mode: z.enum(["replace", "append"]).default("replace"), preferences: z.object({ goal: z.string().max(200).optional(), niche: z.string().max(200).optional(), toneOfVoice: z.string().max(200).optional(), keywords: z.array(z.string().max(100)).max(20).optional() }).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: report, error } = await supabase
      .from("research_reports")
      .select("id, mode, subject, dna_report, raw_data, status")
      .eq("id", data.id)
      .single();
    if (error || !report) throw new Error("Report not found");
    if (report.status !== "ready") throw new Error("Report is not ready yet");

    // Append mode continues numbering from the current max and must not
    // repeat concepts or hooks already on the report. Capped at 4 batches.
    let existingIdeas: any[] = [];
    if (data.mode === "append") {
      const { data: existing } = await supabase
        .from("content_ideas")
        .select("idea_number, hook, title")
        .eq("research_report_id", report.id);
      existingIdeas = existing ?? [];
      if (existingIdeas.length >= MAX_IDEAS_PER_REPORT) {
        throw new Error(`This report already has the maximum of ${MAX_IDEAS_PER_REPORT} ideas.`);
      }
    }
    const offset = data.mode === "append" ? Math.max(0, ...existingIdeas.map((i: any) => Number(i.idea_number) || 0)) : 0;
    const existingHooks = existingIdeas.map((i: any) => String(i.hook ?? ""));
    const range = (cat: number) => `${offset + cat * IDEAS_PER_CATEGORY + 1}-${offset + (cat + 1) * IDEAS_PER_CATEGORY}`;

    // Paid AI call — debit atomically before invoking the model; the whole
    // generation below is wrapped so a failure refunds the exact amount.
    // Each batch gets its own attempt id so a failed "add 25 more" can be
    // refunded even when an earlier batch on the same report was refunded.
    const ideasAttemptId = crypto.randomUUID();
    await debitCredits(userId, ACTION_COSTS.ideas, "debit_ideas", "research_report", report.id, ideasAttemptId);
    try {

    const system = `You are IG Cloner's senior viral content strategist. Your reputation rests on the quality of these 25 content ideas.
Every idea MUST be specific, immediately actionable, and grounded in the ACTUAL data from this account — not generic advice.

REJECT an idea if it:
- Could apply to any account in any niche ("Post more consistently")
- Does not include a specific, ready-to-use hook line
- Does not specify the exact format (Reel / Carousel / Image)
- Does not explain WHY it will perform based on this account's data
- Sounds like something a generic AI calendar would generate

APPROVE an idea if it:
- Uses the SPECIFIC language patterns found in this account's captions
- References the SPECIFIC audience this account attracts
- Has a hook line the user can literally copy and post tomorrow
- Is informed by what ALREADY performed on this account or this niche

Return ONLY a JSON array of exactly 25 objects. No prose, no markdown fences, no wrapper object.`;

    const shape = `{
  "source_post_index": number | null, // exact source post index for Steal the Frame and Amplify What Works
  "idea_number": ${offset + 1}..${offset + IDEAS_PER_BATCH},
  "category": "Steal the Frame" | "Exploit the Gaps" | "Amplify What Works" | "Original Authority" | "Viral Formats",
  "title": string,
  "format": "Reel" | "Carousel" | "Image",
  "platform": string,
  "hook": string,                       // exact first line — ready to post
  "description": string,                // one sentence concept
  "why_it_works": string,               // reference specific data from this account
  "caption_opener": string,             // first 2-3 lines of caption
  "cta": string,                        // match this account's proven CTA patterns
  "viral_mechanism": "save-worthy" | "share-worthy" | "comment-triggering" | "scroll-stopping",
  "production_difficulty": "easy (30 min)" | "medium (2 hours)" | "hard (half day)",
  "hashtags": [string],
  "virality_score": 0-100,
  "difficulty_score": 0-100,
  "competition_score": 0-100,
  "business_value_score": 0-100,
  "audience_interest_score": 0-100,
  "production_time_score": 0-100,
  "confidence_score": 0-100
}`;

    const prompt = `Subject: ${report.subject} (mode: ${report.mode})
Current date (UTC): ${new Date().toISOString().slice(0,10)}
Do not invent first-person earnings, results, testimonials, credentials, or experiments. If a concept needs the creator's own evidence, explicitly say so in the concept and use a non-fabricated hook. Do not present predictions or an unscripted experiment as a proven financial result. Keep dates current unless quoting historic source material.
Content DNA report (grounded in real scrape):
${JSON.stringify(report.dna_report)}
INDEXED SOURCE POSTS (complete evidence):
${JSON.stringify(((report.raw_data as any)?.posts ?? []).map(toPromptPost))}
USER PREFERENCES (prioritize selected values over inferred niche or tone):
${JSON.stringify(data.preferences ?? {})}
If no user niche is selected, use the account's audience. No posts means PROFILE-ONLY suggestions: never claim a scraped best performer. Explain the specific bio/audience inference instead and use null source_post_index.
For Steal the Frame and Amplify What Works with posts, source_post_index MUST reference an actual post and why_it_works MUST quote or describe that specific post and its observed engagement. Scores are predictions, not measured probabilities.
${data.mode === "append" ? `ALREADY GENERATED — do not repeat these concepts or hooks:
${JSON.stringify(existingIdeas.map((i: any) => ({ title: i.title, hook: i.hook })))}
` : ""}
Generate EXACTLY 25 content ideas distributed across 5 strategy categories, 5 ideas each:

CATEGORY 1 — "Steal the Frame" (ideas ${range(0)}): Clone the exact format of the account's best-performing posts. Same structure, same hook type, same format — adapted for the user.
CATEGORY 2 — "Exploit the Gaps" (ideas ${range(1)}): Target the specific content gaps this account is missing. Content their audience clearly wants but isn't getting.
CATEGORY 3 — "Amplify What Works" (ideas ${range(2)}): Take the highest-performing hooks and angles from this account and make each 10x stronger, more specific, more viral.
CATEGORY 4 — "Original Authority" (ideas ${range(3)}): Original angles NOT present on this account that position the user as a trusted authority.
CATEGORY 5 — "Viral Formats" (ideas ${range(4)}): Proven viral formats (transformation, myth-busting, listicle, before/after, day-in-the-life, hot take) applied to this niche.

Each object MUST match this shape:
${shape}

Return a flat JSON array of 25 objects. Nothing else.`;

    const posts = (report.raw_data as any)?.posts ?? [];
    // 25 ideas x 17 fields sits near the old 24k token ceiling; allow 32k.
    const ideas = validateIntelIdeas(await generateIntelJson(system, prompt, { maxTokens: 32000 }), posts, { offset, existingHooks });
    const sample = sampleConfidence(posts.length);

    // Replace mode wipes prior ideas so re-runs don't duplicate; append
    // mode keeps them and continues numbering.
    if (data.mode === "replace") {
      const { error: deleteError } = await supabase.from("content_ideas").delete().eq("research_report_id", data.id);
      if (deleteError) throw new Error(deleteError.message);
    }

    const rows = ideas.map((i: any, idx: number) => ({
      user_id: userId,
      research_report_id: data.id,
      title: String(i.title ?? "Untitled").slice(0, 200),
      hook: String(i.hook ?? "").slice(0, 400),
      description: String(i.description ?? "").slice(0, 1000),
      format: String(i.format ?? "Post"),
      platform: String(i.platform ?? "Instagram"),
      cta: String(i.cta ?? ""),
      hashtags: Array.isArray(i.hashtags) ? i.hashtags.slice(0, 20) : [],
      category: String(i.category ?? "").slice(0, 60) || null,
      idea_number: Number(i.idea_number) || idx + 1,
      caption_opener: String(i.caption_opener ?? "").slice(0, 800) || null,
      why_it_works: String(i.why_it_works ?? "").slice(0, 500) || null,
      viral_mechanism: String(i.viral_mechanism ?? "").slice(0, 60) || null,
      production_difficulty: String(i.production_difficulty ?? "").slice(0, 60) || null,
      virality_score: Number(i.virality_score) || 0,
      difficulty_score: Number(i.difficulty_score) || 0,
      competition_score: Number(i.competition_score) || 0,
      business_value_score: Number(i.business_value_score) || 0,
      audience_interest_score: Number(i.audience_interest_score) || 0,
      production_time_score: Number(i.production_time_score) || 0,
      // Confidence is computed from evidence, not the model's guess; the
      // model's number is kept only as a debugging basis.
      confidence_score: computeIdeaConfidence({ idea: i, posts, sample }),
      predicted_virality_basis: Number(i.confidence_score) || null,
    }));
    const { error: insErr } = await supabase
      .from("content_ideas")
      .insert(rows);
    if (insErr) throw new Error(insErr.message);
    // Return the full idea list (append mode keeps prior batches).
    const { data: all } = await supabase
      .from("content_ideas")
      .select("*")
      .eq("research_report_id", data.id)
      .order("idea_number", { ascending: true });
    return { ideas: all ?? [] };
    } catch (e) {
      await refundCredits(userId, ACTION_COSTS.ideas, "research_report", report.id, ideasAttemptId);
      throw e;
    }
  });

// ── Research → Create handoff and data-connection status ────────────

/** One saved idea, so Create can open with its hook, format, caption opener, CTA and hashtags. */
export const getContentIdea = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { data: idea, error } = await context.supabase
      .from("content_ideas")
      .select("id, research_report_id, title, hook, format, description, caption_opener, cta, hashtags")
      .eq("id", data.id)
      .single();
    if (error || !idea) throw new Error("Idea not found");
    return { idea };
  });

/** Free, read-only check of the Instagram data connection research will use (own key first, then the shared one). */
export const getResearchAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { resolveApifyToken, hasOwnApifyKey, checkApifyToken } = await import("@/lib/apify.server");
    const [token, own] = await Promise.all([resolveApifyToken(context.supabase, context.userId), hasOwnApifyKey(context.supabase, context.userId)]);
    if (!token) return { usable: false, checked: true, source: "none" as const };
    try {
      const status = await checkApifyToken(token);
      if (status !== 200) console.error("[research] data connection check failed", status, own ? "own key" : "platform token");
      return { usable: status === 200, checked: true, source: own ? ("own" as const) : ("platform" as const) };
    } catch {
      // The check itself could not run; do not show a false warning.
      return { usable: true, checked: false, source: own ? ("own" as const) : ("platform" as const) };
    }
  });

// ── Dashboard widgets ────────────────────────────────────────────────

export const getResearchDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [recent, saved, watch, ideas] = await Promise.all([
      context.supabase
        .from("research_reports")
        .select("id, mode, subject, opportunity_score, status, created_at")
        .order("created_at", { ascending: false })
        .limit(5),
      context.supabase
        .from("research_reports")
        .select("id, mode, subject, opportunity_score, created_at")
        .eq("is_saved", true)
        .order("created_at", { ascending: false })
        .limit(5),
      context.supabase
        .from("competitor_watchlist")
        .select("id, handle, display_name, platform, last_report_id")
        .order("created_at", { ascending: false })
        .limit(10),
      context.supabase
        .from("content_ideas")
        .select("id, title, format, platform, virality_score, confidence_score, research_report_id")
        .order("confidence_score", { ascending: false })
        .limit(8),
    ]);
    return {
      recent: recent.data ?? [],
      saved: saved.data ?? [],
      watchlist: watch.data ?? [],
      trending: ideas.data ?? [],
    };
  });

const WatchInput = z.object({ handle: z.string().min(1).max(80), display_name: z.string().optional() });

export const addCompetitor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => WatchInput.parse(d))
  .handler(async ({ data, context }) => {
    const handle = data.handle.replace(/^@/, "").trim();
    const { data: row, error } = await context.supabase
      .from("competitor_watchlist")
      .upsert(
        { user_id: context.userId, handle, display_name: data.display_name, platform: "instagram" },
        { onConflict: "user_id,platform,handle" },
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return { competitor: row };
  });

export const removeCompetitor = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => IdInput.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from("competitor_watchlist").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ── Save a Content Idea into the Campaign Planner (calendar_items) ────

const SaveIdeaInput = z.object({
  idea_id: z.string().uuid(),
  scheduled_for: z.string().optional(), // ISO date (YYYY-MM-DD)
});

export const saveIdeaToPlanner = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SaveIdeaInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: idea, error } = await supabase
      .from("content_ideas")
      .select("*")
      .eq("id", data.idea_id)
      .single();
    if (error || !idea) throw new Error("Idea not found");

    // Default: schedule for tomorrow if no date supplied.
    let scheduled = data.scheduled_for;
    if (!scheduled) {
      const t = new Date();
      t.setDate(t.getDate() + 1);
      scheduled = t.toISOString().slice(0, 10);
    }

    const { data: inserted, error: insErr } = await supabase
      .from("calendar_items")
      .insert({
        user_id: userId,
        research_report_id: (idea as any).research_report_id ?? null,
        niche: null,
        scheduled_for: scheduled,
        post_type: (idea as any).format ?? "Post",
        title: (idea as any).title ?? null,
        hook: (idea as any).hook ?? null,
        caption: (idea as any).description ?? null,
        cta: (idea as any).cta ?? null,
        platforms: (idea as any).platform ? [(idea as any).platform] : ["Instagram"],
        hashtags: Array.isArray((idea as any).hashtags) ? (idea as any).hashtags : [],
        priority: "normal",
        confidence: Number((idea as any).confidence_score) || 0,
        status: "planned",
      })
      .select("id, scheduled_for")
      .single();
    if (insErr) throw new Error(insErr.message);
    return { item: inserted };
  });