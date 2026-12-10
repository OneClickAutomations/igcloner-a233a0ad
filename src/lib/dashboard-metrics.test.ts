import { describe, expect, it } from "vitest";
import {
  activeDays,
  countPreviousMonth,
  countThisMonth,
  dailySeries,
  dashboardContent,
  monthDelta,
} from "./dashboard-metrics";

const NOW = new Date(2026, 10, 15, 12, 0, 0); // Nov 15 2026, local noon

describe('Create dashboard totals', () => {
  const date = '2026-11-10T12:00:00Z';
  it('includes generated images, carousels and reels alongside legacy clones', () => {
    const result = dashboardContent([{ id: 'c', analysis_id: 'a', created_at: date }], [], [
      { id: 'image', format: 'image', created_at: date, media: [{ url: '/image.jpg', type: 'image' }] },
      { id: 'carousel', format: 'carousel', created_at: date, media: [{ url: '/one.jpg', type: 'image' }, { url: '/two.jpg', type: 'image' }] },
      { id: 'reel', format: 'film', created_at: date, media: [{ url: '/reel.mp4', type: 'video' }] },
      { id: 'unmade', thumbnail: '/source.jpg', media: [] },
    ], []);
    expect(result.generated).toHaveLength(4);
    expect(countThisMonth(result.generated.map(r => r.date), NOW)).toBe(4);
    expect(result.generated.some(r => r.projectId === 'unmade')).toBe(false);
  });
  it('includes standalone Create drafts and counts a linked draft/project only once', () => {
    const result = dashboardContent([], [{ id: 'bookmark', analysis_id: 'a', created_at: date }],
      [{ id: 'p', created_at: date }, { id: 'p', created_at: date }], [
        { id: 'linked', title: 'Linked', updated_at: date, state: { projectId: 'p', flow: 'v3' } },
        { id: 'draft', title: 'New idea', updated_at: date, state: { flow: 'v3', kind: 'image' } },
      ]);
    expect(result.saved).toHaveLength(3);
    expect(result.saved.filter(r => r.projectId === 'p')).toHaveLength(1);
    expect(result.saved.find(r => r.draftId === 'draft')?.guided).toBe(true);
    expect(result.generated).toHaveLength(0);
  });
  it('uses project creation dates rather than edits for monthly comparisons', () => {
    const result = dashboardContent([], [], [{ id: 'p', created_at: '2026-10-10T12:00:00Z', updated_at: date,
      media: [{ url: '/image.jpg', type: 'image' }] }], []);
    expect(countThisMonth(result.generated.map(r => r.date), NOW)).toBe(0);
    expect(countPreviousMonth(result.generated.map(r => r.date), NOW)).toBe(1);
  });
});

describe("monthDelta", () => {
  it("previous month zero with current activity → 'New', never Infinity/NaN", () => {
    const d = monthDelta(5, 0);
    expect(d.pct).toBeNull();
    expect(d.kind).toBe("new");
    expect(d.label).toBe("New");
    expect(d.label).not.toMatch(/Infinity|NaN/);
  });

  it("previous month zero and no activity → none, no pill", () => {
    const d = monthDelta(0, 0);
    expect(d.kind).toBe("none");
    expect(d.label).toBe("");
  });

  it("negative delta → down kind with signed percent", () => {
    const d = monthDelta(3, 10);
    expect(d.pct).toBe(-70);
    expect(d.kind).toBe("down");
    expect(d.label).toBe("-70% vs last month");
  });

  it("exactly zero delta → flat, no arrow wording", () => {
    const d = monthDelta(4, 4);
    expect(d.pct).toBe(0);
    expect(d.kind).toBe("flat");
    expect(d.label).toBe("No change");
  });

  it("positive delta rounds to a whole percent", () => {
    const d = monthDelta(13, 10);
    expect(d.pct).toBe(30);
    expect(d.kind).toBe("up");
    expect(d.label).toBe("+30% vs last month");
  });
});

describe("dailySeries", () => {
  it("returns one point per day in the window, zero days included", () => {
    const s = dailySeries([], 30, NOW);
    expect(s).toHaveLength(30);
    expect(s.every((n) => n === 0)).toBe(true);
  });

  it("buckets counts onto the right days, oldest first", () => {
    const today = new Date(2026, 10, 15, 9, 0, 0).toISOString();
    const yesterday = new Date(2026, 10, 14, 23, 0, 0).toISOString();
    const s = dailySeries([today, today, yesterday], 3, NOW);
    expect(s).toEqual([0, 1, 2]);
  });

  it("ignores dates outside the window and invalid values", () => {
    const old = new Date(2026, 9, 1, 12, 0, 0).toISOString();
    const s = dailySeries([old, null, "not-a-date"], 14, NOW);
    expect(s).toHaveLength(14);
    expect(s.reduce((a, b) => a + b, 0)).toBe(0);
  });
});

describe("month buckets", () => {
  const inNov = new Date(2026, 10, 3, 10, 0, 0).toISOString();
  const inOct = new Date(2026, 9, 20, 10, 0, 0).toISOString();
  const inSep = new Date(2026, 8, 5, 10, 0, 0).toISOString();

  it("countThisMonth only counts the current calendar month", () => {
    expect(countThisMonth([inNov, inOct, inSep, null], NOW)).toBe(1);
  });

  it("countPreviousMonth only counts the previous calendar month", () => {
    expect(countPreviousMonth([inNov, inOct, inOct, inSep], NOW)).toBe(2);
  });
});

describe("activeDays", () => {
  it("counts distinct days with activity in the window", () => {
    const d1 = new Date(2026, 10, 14, 8, 0, 0).toISOString();
    const d1b = new Date(2026, 10, 14, 20, 0, 0).toISOString();
    const d2 = new Date(2026, 10, 10, 12, 0, 0).toISOString();
    expect(activeDays([d1, d1b, d2], 30, NOW)).toBe(2);
  });

  it("is zero when there is no history", () => {
    expect(activeDays([], 30, NOW)).toBe(0);
  });
});
