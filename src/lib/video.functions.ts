import { createServerFn } from "@tanstack/react-start";
import { OMNI, SEEDANCE, VEO_FAST, VEO_LITE, buildVideoRequest, planClip, type VideoResolution } from "./video-models";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Reel video generation runs on the Lovable AI gateway and is paid from video credits.
 * Routing, limits, prices and request bodies come from video-models.ts; no outside video provider is used.
 * Legacy picker ids from saved drafts still resolve.
 */
const GATEWAY = "https://ai.gateway.lovable.dev";
const MODEL_MAP = { auto: "auto", omni: OMNI, seedance: SEEDANCE, "veo-fast": VEO_FAST, "veo-lite": VEO_LITE, "veo3-fast": VEO_FAST, veo3: VEO_FAST, "kling-2.1": VEO_LITE } as const;
export type ReelVideoModel = keyof typeof MODEL_MAP;
const KIND = "reel_clip";

/** A reference picture comes from a real post, so it is treated as a real person and never sent to Seedance. */
export function reelClipPlan(model: ReelVideoModel, duration: number, opts: { hasImage?: boolean; hasEndImage?: boolean; resolution?: VideoResolution } = {}) {
  return planClip({ seconds: duration, requested: MODEL_MAP[model], realPerson: Boolean(opts.hasImage), hasEndFrame: Boolean(opts.hasImage && opts.hasEndImage), resolution: opts.resolution });
}
export function reelClipCredits(model: ReelVideoModel, duration: number, opts: { hasImage?: boolean; hasEndImage?: boolean; resolution?: VideoResolution } = {}) {
  return reelClipPlan(model, duration, opts).videoCredits;
}

const SubmitInput = z.object({
  prompt: z.string().min(10).max(8000),
  model: z.enum(["auto", "omni", "seedance", "veo-fast", "veo-lite", "veo3-fast", "veo3", "kling-2.1"]).default("auto"),
  aspect_ratio: z.enum(["16:9", "9:16", "1:1"]).default("9:16"),
  duration: z.number().int().min(3).max(30).default(8),
  resolution: z.enum(["720p", "1080p"]).default("720p"),
  generate_audio: z.boolean().default(false),
  image_url: z.string().url().optional(),
  end_image_url: z.string().url().optional(),
  confirmedCredits: z.number().int().nonnegative().optional(),
});

async function imageInput(url: string) {
  if (!url.startsWith("https://")) return null;
  const r = await fetch(url).catch(() => null);
  if (!r?.ok) return null;
  const buf = new Uint8Array(await r.arrayBuffer());
  if (!buf.length || buf.length > 10 * 1024 * 1024) return null;
  let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { bytesBase64Encoded: btoa(s), mimeType: r.headers.get("content-type") || "image/jpeg" };
}

export const submitVideoJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SubmitInput.parse(d))
  .handler(async ({ data, context }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("AI connection is not configured.");
    const image = data.image_url ? await imageInput(data.image_url) : null;
    const end = image && data.end_image_url ? await imageInput(data.end_image_url) : null;
    const plan = reelClipPlan(data.model, data.duration, { hasImage: Boolean(image), hasEndImage: Boolean(end), resolution: data.resolution });
    const { model, seconds, videoCredits: credits } = plan;
    if (data.confirmedCredits !== undefined && data.confirmedCredits !== credits) throw new Error(`The price changed to ${credits} video credits. Nothing was charged; press Generate again to confirm.`);
    const attemptId = crypto.randomUUID();
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: debit, error } = await db.rpc("debit_video_credits", { p_user: context.userId, p_amount: credits, p_kind: KIND, p_entity: attemptId, p_attempt: attemptId });
    if (error) throw new Error(error.message);
    if (!(debit as any)?.ok) throw new Error(`You need ${credits} video credits for this ${seconds}-second clip (you have ${(debit as any)?.balance ?? 0}). Nothing was charged.`);
    const refund = () => db.rpc("refund_video_credits", { p_user: context.userId, p_kind: KIND, p_entity: attemptId, p_attempt: attemptId });
    try {
      const res = await fetch(`${GATEWAY}/v1/videos`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Lovable-AIG-SDK": "fetch" },
        body: JSON.stringify({ model, ...buildVideoRequest(model, { prompt: data.prompt, start: image, end, seconds, resolution: plan.resolution, audio: data.generate_audio, aspectRatio: data.aspect_ratio === "16:9" ? "16:9" : "9:16" }) }),
      });
      const j: any = await res.json().catch(() => null);
      if (!res.ok || !j?.id) throw new Error(`Video provider error (${res.status}): ${String(j?.message ?? j?.error?.message ?? "").slice(0, 300)}`);
      return { attemptId, requestId: j.id as string, modelSlug: model, statusUrl: "", responseUrl: "", credits };
    } catch (e) { await refund(); throw new Error(`${(e as Error).message} Your ${credits} video credits were refunded.`); }
  });

const PollInput = z.object({
  requestId: z.string().min(1).max(300),
  modelSlug: z.string().min(1),
  statusUrl: z.string().optional(),
  responseUrl: z.string().optional(),
  attemptId: z.string().uuid().optional(),
});

export const pollVideoJob = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => PollInput.parse(d))
  .handler(async ({ data, context }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("AI connection is not configured.");
    if (!data.attemptId) throw new Error("Missing video attempt.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: owned } = await db.from("video_credit_ledger").select("id").eq("user_id", context.userId).eq("idempotency_key", `debit:${KIND}:${data.attemptId}:${data.attemptId}`).maybeSingle();
    if (!owned) throw new Error("No owned video debit found for this clip.");
    const r = await fetch(`${GATEWAY}/v1/videos/${encodeURIComponent(data.requestId)}`, { headers: { Authorization: `Bearer ${key}` } });
    const job: any = await r.json().catch(() => null);
    if (!r.ok) throw new Error(`Status check failed (${r.status}): ${String(job?.message ?? "").slice(0, 200)}`);
    if (job.status === "failed") {
      await db.rpc("refund_video_credits", { p_user: context.userId, p_kind: KIND, p_entity: data.attemptId, p_attempt: data.attemptId });
      throw new Error(`Video generation failed: ${job.error?.message ?? "provider error"}. Video credits refunded.`);
    }
    if (job.status !== "completed") return { status: job.status === "queued" ? "IN_QUEUE" : "IN_PROGRESS", queuePosition: null, videoUrl: null as string | null };
    const path = `${context.userId}/reel-clips/${data.attemptId}.mp4`;
    const { data: signedExisting } = await db.storage.from("project-assets").createSignedUrl(path, 60 * 60 * 24 * 7);
    if (signedExisting?.signedUrl) return { status: "COMPLETED" as const, queuePosition: null, videoUrl: signedExisting.signedUrl };
    const c = await fetch(`${GATEWAY}/v1/videos/${encodeURIComponent(data.requestId)}/content`, { headers: { Authorization: `Bearer ${key}` } });
    if (!c.ok) throw new Error(`Video download failed (${c.status}).`);
    const bytes = new Uint8Array(await c.arrayBuffer());
    const { error: up } = await db.storage.from("project-assets").upload(path, bytes, { contentType: "video/mp4", upsert: true });
    if (up) throw new Error(up.message);
    const { data: signed } = await db.storage.from("project-assets").createSignedUrl(path, 60 * 60 * 24 * 7);
    return { status: "COMPLETED" as const, queuePosition: null, videoUrl: signed?.signedUrl ?? null };
  });
