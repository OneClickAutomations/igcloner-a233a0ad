/** Verified source: owner-confirmed purchase receipts, 2026-11-08:
 * $15 / 50 workspace credits and $30 / 100 workspace credits = $0.30 each.
 * Pricing policy is centralized; existing ACTION_COSTS and plans are unchanged.
 */
export const STUDIO_PRICING = {
  workspaceCreditUsd: 0.30,
  customerCreditUsd: 0.145,
  costCeiling: 0.35,
  source: 'Owner-confirmed purchase prices: $15/50 credits and $30/100 credits, 2026-11-08',
  /** Upper-bound estimate from the gateway's published GPT Image rate (~0.00012 credits/output token, ~8k tokens). */
  stillWorkspaceCredits: 1 as number | null,
  /** AI storyboard writing, plan credits per film. */
  storyboardPlanCredits: 2,
  video: {
    approved: true as boolean,
    purchasesEnabled: false as boolean,
    unitCostUsd: 0.12,
    voiceoverUsdPerCharacter: 0.0002 as number | null,
    /** Measured 2026-11-08 (12.4s take): 116 ElevenLabs chars ≈ $0.023 + Claude writing 0.033 workspace credits ≈ $0.010 = ~$0.033 → ceil($/0.12) = 1 video credit. */
    narrationCredits: 1,
    /** One-time free trial: exactly one 60s draft — 60s Veo Lite (30) + render (2) + narration (1) = 33 credits ≈ $3.96 max cost. */
    trialCredits: 33,
    /** Accounts created on/after this date receive the trial. */
    trialStartsAt: '2026-11-08T00:00:00Z',
    packs: [
      { id: 'trial', name: 'Trial', credits: 40, usd: 15 },
      { id: 'standard', name: 'Standard', credits: 160, usd: 49 },
      { id: 'bulk', name: 'Bulk', credits: 400, usd: 109 },
    ],
  },
  /**
   * Workspace credits per second, per model and resolution, from the Lovable AI gateway model list (2026-12-07).
   * Veo and Seedance are published per-second prices. Omni is billed per token, so its 720p rate comes from one
   * measured 4s sample (1.629 credits) and its 1080p rate is scaled by pixel count: both stay PROVISIONAL.
   */
  videoRates: {
    'google/gemini-omni-1.1-flash': { '720p': 0.41, '1080p': 0.92 },
    'bytedance/seedance-2.5': { '720p': 0.9248 },
    'google/veo-3.1-fast': { '720p': 0.4, '1080p': 0.48 },
    'google/veo-3.1-lite': { '720p': 0.2, '1080p': 0.32 },
  },
  /** 720p rates, kept for existing callers. */
  rates: { 'google/veo-3.1-fast':0.4, 'google/veo-3.1-lite':0.2, 'google/gemini-omni-1.1-flash':0.41, 'bytedance/seedance-2.5':0.9248 },
  provisional: ['google/gemini-omni-1.1-flash','stillWorkspaceCredits'] as readonly string[],
  renderUsdPerMinute: 0.20,
  /**
   * ElevenLabs music and sound effects, measured on the owner's Creator plan 2026-12-07:
   * a 10s music_v1 track moved the usage counter by 138 credits (~14/s) and a 2s sound effect reported
   * character-cost 22 (11/s). Creator is $22 per 100,000 credits = $0.00022 per credit.
   */
  audio: { elevenUsdPerCredit: 0.00022, musicCreditsPerSecond: 14, sfxCreditsPerSecond: 11 },
} as const;
export const VIDEO_BALANCE_KEY = ['video-credit-balance'] as const;
export function videoCreditsForUsd(usd: number) {
  if (!Number.isFinite(usd) || usd < 0) throw new Error('Invalid video cost.');
  return Math.max(0, Math.ceil(usd / STUDIO_PRICING.video.unitCostUsd - 1e-9));
}
export function videoCreditsForWorkspace(workspace: number) {
  return videoCreditsForUsd(workspace * STUDIO_PRICING.workspaceCreditUsd);
}
export function videoBalanceQuote(credits: number, balance: number, seconds: number) {
  return { credits, balance, remaining: Math.max(0, balance - credits), sufficient: balance >= credits,
    equivalent: `This ${seconds}-second video will use ${credits} of your ${balance} video credits.`,
    afterwards: balance >= credits ? `${balance - credits} video credits will remain afterwards.` : `You need ${credits - balance} more video credits. Nothing will be charged; your storyboard and approved stills are saved.` };
}
export function videoPackMargin(pack: {credits:number;usd:number}) {
  return {cost: pack.credits * STUDIO_PRICING.video.unitCostUsd, usdPerCredit: pack.usd / pack.credits,
    grossMargin: 1 - pack.credits * STUDIO_PRICING.video.unitCostUsd / pack.usd};
}
export function priceUsd(cost: number, ceiling: number = STUDIO_PRICING.costCeiling) {
  if(!Number.isFinite(cost)||cost<0||ceiling<=0||ceiling>1)throw new Error('Invalid cost or ceiling.');
  const customerCredits=Math.ceil(cost/(STUDIO_PRICING.customerCreditUsd*ceiling));
  const revenue=customerCredits*STUDIO_PRICING.customerCreditUsd;
  return { usd:cost,customerCredits,revenue,grossMargin:revenue===0?null:1-cost/revenue };
}
export function priceWorkspace(workspaceCredits: number, ceiling: number = STUDIO_PRICING.costCeiling) {
  return {workspaceCredits,...priceUsd(workspaceCredits*STUDIO_PRICING.workspaceCreditUsd,ceiling)};
}
export function monthlyCreditEquivalent(credits:number,allowance:number|null,subject='This action') {
  return allowance ? `${subject} will use ${credits} of your ${allowance} monthly credits.` : `${subject} will use ${credits} customer credits.`;
}
export function videoCostSummary(model:keyof typeof STUDIO_PRICING.rates,durations:number[],stillCost:number|null=STUDIO_PRICING.stillWorkspaceCredits) {
  const clips=durations.map(seconds=>priceWorkspace(seconds*STUDIO_PRICING.rates[model]));
  const render=priceUsd(durations.reduce((n,s)=>n+s,0)/60*STUDIO_PRICING.renderUsdPerMinute);
  const stills=stillCost===null?null:priceWorkspace(stillCost*durations.length);
  const knownUsd=clips.reduce((n,c)=>n+c.usd,0)+render.usd+(stills?.usd??0);
  return {clips,render,stills,knownSubtotal:priceUsd(knownUsd),perActionCredits:clips.reduce((n,c)=>n+c.customerCredits,0)+render.customerCredits+(stills?durations.length*priceWorkspace(stillCost as number).customerCredits:0),complete:false as const};
}