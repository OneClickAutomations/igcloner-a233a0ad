import { describe, expect, it } from 'vitest';
import { EMPTY_FLOW, proposedHook, NAV_ITEMS, canOpen, changeSummary, confirmedHook, creditSummary, flowInstructions, flowSteps, libraryTab, restoreFlow, resumeStepKey, stepBlocker, type FlowState } from './create-flow';

const base: FlowState = { ...EMPTY_FLOW, analysisId: 'a', hook: { proposed: 'She misses the bottles and kicks the table', correction: '' } };

describe('sidebar', () => {
  it('has exactly five items in order', () => {
    expect(NAV_ITEMS.map(i => i.title)).toEqual(['Home', 'Create', 'Library', 'Calendar', 'Settings']);
    expect(NAV_ITEMS.map(i => i.url)).toEqual(['/dashboard', '/create', '/library', '/calendar', '/settings']);
  });
  it('shows one credit total with both balances', () => {
    expect(creditSummary(40, 33)).toEqual({ total: 73, plan: 40, video: 33 });
    expect(creditSummary(40, undefined).total).toBeNull();
  });
});

describe('create stepper', () => {
  it('uses eight steps for a reel and drops animate and sound for pictures', () => {
    expect(flowSteps('reel')).toEqual(['start', 'breakdown', 'yours', 'stills', 'animate', 'sound', 'review', 'publish']);
    expect(flowSteps('image')).toEqual(['start', 'breakdown', 'yours', 'generate', 'review', 'publish']);
    expect(flowSteps('carousel')).not.toContain('sound');
  });
  it('cannot skip the hook confirmation', () => {
    expect(canOpen(base, 'breakdown')).toBe(true);
    for (const key of flowSteps('reel').slice(2)) expect(stepBlocker({ ...base, projectId: 'p', production: { clipsReady: 3 } }, key)).toMatch(/Confirm the hook/);
  });
  it('accepts Yes, or No only with the real hook written', () => {
    expect(canOpen({ ...base, hook: { ...base.hook, answer: 'yes' } }, 'yours')).toBe(true);
    expect(canOpen({ ...base, hook: { ...base.hook, answer: 'no', correction: ' ' } }, 'yours')).toBe(false);
    expect(canOpen({ ...base, hook: { ...base.hook, answer: 'no', correction: 'He drops the cake' } }, 'yours')).toBe(true);
  });
  it('feeds the owner correction, not the AI guess, into later prompts', () => {
    const hook = { proposed: 'AI guess', answer: 'no' as const, correction: 'He drops the cake' };
    expect(confirmedHook(hook)).toBe('He drops the cake');
    expect(flowInstructions({ hook, changes: base.changes, kind: 'reel' })).toContain('He drops the cake');
    expect(flowInstructions({ hook, changes: base.changes, kind: 'reel' })).not.toContain('AI guess');
  });
  it('resumes at the saved step', () => {
    const saved: FlowState = { ...base, hook: { ...base.hook, answer: 'yes' }, projectId: 'p', production: { clipsReady: 2 }, stepKey: 'sound' };
    expect(restoreFlow(JSON.parse(JSON.stringify(saved))).stepKey).toBe('sound');
  });
  it('pulls a resume back to the hook step when it was never confirmed', () => {
    expect(resumeStepKey({ ...base, projectId: 'p', stepKey: 'animate' })).toBe('breakdown');
    expect(resumeStepKey({ ...EMPTY_FLOW, stepKey: 'review' })).toBe('start');
  });
  it('keeps sound and review closed until a clip exists', () => {
    const s: FlowState = { ...base, hook: { ...base.hook, answer: 'yes' }, projectId: 'p' };
    expect(canOpen(s, 'animate')).toBe(true);
    expect(canOpen(s, 'sound')).toBe(false);
  });
  it('defaults to the same look with a new face', () => {
    expect(changeSummary(EMPTY_FLOW.changes)).toContain('the same look with a new face');
  });
});

describe('hook sentence', () => {
  it('tells the first and last beat as one sentence without report tags', () => {
    const a = { evidence: { video: { shots: [{ start: 0, end: 2, action: 'She lines up to kick the bottles.' }, { start: 2, end: 5, action: 'She kicks the table instead and celebrates (observed, 0:03).' }] } } };
    expect(proposedHook(a)).toBe('She lines up to kick the bottles, then she kicks the table instead and celebrates');
  });
});

describe('library tabs', () => {
  it('sorts items into the four tabs', () => {
    expect(libraryTab({ media: [], status: 'draft' })).toBe('progress');
    expect(libraryTab({ media: [{}], finished: true })).toBe('ready');
    expect(libraryTab({ media: [{}], job: { status: 'scheduled' } })).toBe('scheduled');
    expect(libraryTab({ media: [{}], job: { status: 'partially_published' } })).toBe('published');
  });
});

import { cleanHookSentence as cleanHook, hookBrief as brief, isRendering as rendering } from './create-flow';
describe('AI hook sentence and Home status', () => {
  it('keeps one clean sentence from the AI reply', () => {
    expect(cleanHook('Hook: "She tries to kick the bottles but misses and kicks the table." Then more text.')).toBe('She tries to kick the bottles but misses and kicks the table');
  });
  it('falls back to the template when the reply is unusable', () => { expect(cleanHook('')).toBe(''); expect(cleanHook('Nope')).toBe(''); });
  it('builds the brief from the beats in time order', () => {
    expect(brief({ evidence: { video: { shots: [{ start: 3, end: 7, action: 'She kicks the table' }, { start: 0, end: 3, action: 'She lines up bottles' }] } } }).split('\n')[0]).toContain('She lines up bottles');
  });
  it('shows Rendering only while a clip or the final video is really being made', () => {
    expect(rendering(['completed'], [])).toBe(false);
    expect(rendering(['in_progress'], [])).toBe(true);
    expect(rendering([], ['rendering'])).toBe(true);
    expect(rendering(['failed'], ['completed', 'failed'])).toBe(false);
  });
});
