import { describe, expect, it } from 'vitest';
import { EMPTY_FLOW, proposedHook, NAV_ITEMS, canOpen, changeSummary, confirmedHook, creditSummary, flowInstructions, flowSteps, libraryTab, restoreFlow, resumeStepKey, stepBlocker, type FlowState } from './create-flow';

const base: FlowState = { ...EMPTY_FLOW, analysisId: 'a', hook: { proposed: 'She misses the bottles and kicks the table', correction: '' } };

describe('sidebar', () => {
  it('has exactly six items in order, Research third', () => {
    expect(NAV_ITEMS.map(i => i.title)).toEqual(['Home', 'Create', 'Research', 'Library', 'Calendar', 'Settings']);
    expect(NAV_ITEMS.map(i => i.url)).toEqual(['/dashboard', '/create', '/research', '/library', '/calendar', '/settings']);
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

import { ideaFlow, ideaPublishCopy, ideaSeed, ideaWrapup, isDataKeyFailure, kindFromPostType, remakeCandidates, remakeSearch, reportSubject } from './create-flow';
describe('research → create', () => {
  it('"Remake this post" prefills the link and sets the type from the post type', () => {
    expect(remakeSearch({ url: 'https://www.instagram.com/reel/ABC/', type: 'Video' })).toEqual({ url: 'https://www.instagram.com/reel/ABC/', kind: 'reel' });
    expect(remakeSearch({ url: 'https://www.instagram.com/p/DEF/', type: 'Sidecar' })?.kind).toBe('carousel');
    expect(remakeSearch({ url: 'https://www.instagram.com/p/GHI/', type: 'Image' })?.kind).toBe('image');
    expect(remakeSearch({ url: 'javascript:alert(1)', type: 'Video' })).toBeNull();
    expect(remakeSearch({ type: 'Video' })).toBeNull();
  });
  it('offers top posts, most liked, most commented and proven hooks once each', () => {
    const list = remakeCandidates({
      topPosts: [{ url: 'https://www.instagram.com/p/A/', type: 'Sidecar', caption: 'Five mistakes', engagement: 900 }],
      performanceMetrics: { highestLikedPost: { url: 'https://www.instagram.com/p/A/', postType: 'Sidecar', likes: 800, comments: 100 }, highestCommentedPost: { url: 'https://www.instagram.com/reel/B/', postType: 'Video', likes: 10, comments: 300 } },
      hookAnalysis: { provenHooks: [{ sourceUrl: 'https://www.instagram.com/reel/C/', actualOpeningLine: 'Stop doing this', engagementOnThisPost: 50 }, { actualOpeningLine: 'No link saved' }] },
    });
    expect(list.map(p => p.url)).toEqual(['https://www.instagram.com/p/A/', 'https://www.instagram.com/reel/B/', 'https://www.instagram.com/reel/C/']);
    expect(list[0]).toMatchObject({ kind: 'carousel', labels: ['Top post #1', 'Most liked'], engagement: 900 });
    expect(list[1]).toMatchObject({ kind: 'reel', labels: ['Most commented'], engagement: 310 });
    expect(list[2]).toMatchObject({ labels: ['Proven hook'], caption: 'Stop doing this' });
  });
  it('"Create this" carries the idea hook, format, caption opener, CTA and hashtags into the project', () => {
    const idea = { id: 'i1', research_report_id: 'r1', title: 'Morning routine myths', hook: 'You do not need a 5am routine', format: 'Carousel', description: 'Bust three myths', caption_opener: 'I stopped waking at 5am.', cta: 'Save this for Monday', hashtags: ['#routine', 'focus'] };
    const flow = ideaFlow(idea);
    expect(flow.kind).toBe('carousel');
    expect(flow.stepKey).toBe('breakdown');
    expect(flow.hook.proposed).toBe('You do not need a 5am routine');
    for (const part of ['You do not need a 5am routine', 'Carousel', 'I stopped waking at 5am.', 'Save this for Monday', '#routine #focus']) expect(flow.changes.note).toContain(part);
    expect(ideaPublishCopy(ideaSeed(idea))).toEqual({ title: 'Morning routine myths', caption: 'I stopped waking at 5am.\n\nSave this for Monday', description: 'I stopped waking at 5am.\n\nSave this for Monday', hashtags: '#routine #focus' });
    expect(Object.keys(ideaWrapup(ideaSeed(idea)).copies)).toEqual(['instagram', 'facebook']);
    expect(flowInstructions({ ...flow, hook: { ...flow.hook, answer: 'yes' } })).toContain('Save this for Monday');
  });
  it('an idea opens Create without a link but still needs the hook confirmed', () => {
    const flow = ideaFlow({ title: 'T', hook: 'A strong opening line', format: 'Reel' });
    expect(flow.kind).toBe('reel');
    expect(canOpen(flow, 'breakdown')).toBe(true);
    expect(stepBlocker(flow, 'yours')).toMatch(/Confirm the hook/);
    expect(canOpen({ ...flow, hook: { ...flow.hook, answer: 'yes' } }, 'yours')).toBe(true);
    expect(restoreFlow(JSON.parse(JSON.stringify(flow))).stepKey).toBe('breakdown');
  });
  it('maps idea formats and reads handles from profile links', () => {
    expect(kindFromPostType('Story')).toBe('reel'); expect(kindFromPostType('Post')).toBe('image');
    expect(reportSubject('competitor', 'https://www.instagram.com/garyvee/')).toBe('garyvee');
    expect(reportSubject('competitor', '@alexhormozi')).toBe('alexhormozi');
    expect(reportSubject('niche', ' fitness coaching ')).toBe('fitness coaching');
  });
  it('asks for a data key only when the data connection was rejected', () => {
    expect(isDataKeyFailure(401)).toBe(true); expect(isDataKeyFailure(403)).toBe(true);
    expect(isDataKeyFailure(500)).toBe(false); expect(isDataKeyFailure(undefined)).toBe(false);
  });
});

import { KIND_QUESTIONS, suggestedKind } from './create-flow';
describe('questions per content type', () => {
  it('asks a reel about outfit and sound, a carousel about neither, an image about outfit only', () => {
    expect([KIND_QUESTIONS.reel.outfit, KIND_QUESTIONS.reel.sound]).toEqual([true, true]);
    expect([KIND_QUESTIONS.carousel.outfit, KIND_QUESTIONS.carousel.sound]).toEqual([false, false]);
    expect([KIND_QUESTIONS.image.outfit, KIND_QUESTIONS.image.sound]).toEqual([true, false]);
  });
  it('leaves outfit and sound out of a carousel plan', () => {
    const plan = changeSummary(EMPTY_FLOW.changes, 'carousel');
    expect(plan).not.toContain('outfit');
    expect(plan).not.toContain('music');
  });
  it('suggests the format the original post already is', () => {
    expect(suggestedKind({ evidence: { video: { shots: [{ start: 0, end: 4 }] } } })).toBe('reel');
    expect(suggestedKind({ evidence: { slides: [{}, {}, {}] } })).toBe('carousel');
    expect(suggestedKind({ evidence: { slides: [{}] } })).toBe('image');
  });
});

import { carouselBrief, sourceScreenWords, sourceSlideWords, splitSlideText } from './create-flow';
import { linkProblem, linkProblemHelp } from './source-ingest';

describe('carousel uses the Make it yours answers', () => {
  it('falls back to the saved answers and hook when the studio box is empty', () => {
    expect(carouselBrief('', { angle: 'We’ll recreate this with: the same words.', confirmedHook: 'She misses the bottle' })).toBe('The key moment that must land: She misses the bottle. We’ll recreate this with: the same words.');
    expect(carouselBrief(undefined, { confirmedHook: 'She misses the bottle' })).toBe('The key moment that must land: She misses the bottle.');
  });
  it('what the owner typed in the studio wins', () => {
    expect(carouselBrief('Focus on founders', { angle: 'old', confirmedHook: 'hook' })).toBe('Focus on founders');
  });
  it('a long note is cut to fit with the hook kept first, never rejected', () => {
    const brief = carouselBrief('', { angle: `The key moment that must land: the twist. ${'x'.repeat(3000)}`, confirmedHook: 'the twist' });
    expect(brief.length).toBe(2000);
    expect(brief.startsWith('The key moment that must land: the twist.')).toBe(true);
  });
  it('Keep words takes the source slide text word for word', () => {
    const words = sourceSlideWords({ slides: [{ exactText: 'STOP SCROLLING\nThis changes everything' }, { exactText: '' }, { exactText: 'Save this post' }] });
    expect(words).toEqual([{ headline: 'STOP SCROLLING', body: 'This changes everything' }, { headline: '', body: '' }, { headline: 'Save this post', body: '' }]);
    expect(sourceSlideWords({ slides: [{ exactText: '' }, { exactText: '' }] })).toEqual([]);
    expect(splitSlideText('one line only')).toEqual({ headline: 'one line only', body: '' });
  });
  it('a video source keeps its on-screen words, in order, each once', () => {
    expect(sourceScreenWords({ scenes: [{ onScreenText: [{ text: 'MOM' }, { text: 'BILLS' }] }, { onScreenText: 'none' }, { onScreenText: [{ text: 'BILLS' }, 'RENT'] }] })).toEqual(['MOM', 'BILLS', 'RENT']);
  });
});

describe('links that are not one post', () => {
  it('a profile link (with a query string) is recognised as a profile', () => {
    expect(linkProblem('https://www.instagram.com/some.handle?igsh=abc123')).toEqual({ kind: 'profile', handle: 'some.handle' });
    expect(linkProblem('instagram.com/some_handle/reels/')).toEqual({ kind: 'profile', handle: 'some_handle' });
    expect(linkProblemHelp({ kind: 'profile', handle: 'some.handle' }).title).toContain('@some.handle');
  });
  it('story links are recognised', () => {
    expect(linkProblem('https://www.instagram.com/stories/handle/3401234567/')).toEqual({ kind: 'story', handle: 'handle' });
  });
  it('post, reel and share links are let through', () => {
    for (const url of ['https://www.instagram.com/reel/DgLrJ51RzHW/?x=1', 'https://www.instagram.com/p/DfNangbBYRX/', 'https://www.instagram.com/handle/p/DfNangbBYRX/', 'https://www.instagram.com/reels/DgLrJ51RzHW/', 'https://www.instagram.com/share/reel/abc', 'https://www.facebook.com/reel/123456789']) expect(linkProblem(url)).toBeNull();
  });
  it('a page with no post in it is not treated as a profile', () => {
    expect(linkProblem('https://www.instagram.com/explore/')).toEqual({ kind: 'not_a_post' });
    expect(linkProblem('https://www.instagram.com/reels/')).toEqual({ kind: 'not_a_post' });
  });
});

import { renderingNote } from './create-flow';
describe('what Home and Library say while a video is being made', () => {
  it('shows the step and how many clips are done out of how many', () => {
    expect(renderingNote({ animating: true, joining: false, clipsDone: 5, clipsTotal: 9 })).toBe('Animating · 5 of 9 clips');
    expect(renderingNote({ animating: false, joining: true, clipsDone: 9, clipsTotal: 9 })).toBe('Joining your clips');
    expect(renderingNote({ animating: false, joining: false, clipsDone: 5, clipsTotal: 9 })).toBeNull();
  });
});
