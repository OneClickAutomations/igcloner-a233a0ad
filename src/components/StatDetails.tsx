import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export interface StatDetail {
  title: string;
  value: number;
  summary: string;
  /** Two like-for-like periods, e.g. this month and last month. */
  periods: [{ label: string; value: number }, { label: string; value: number }];
  pill: ReactNode;
  /** One number per day, oldest first. */
  series: number[];
  seriesLabel: string;
  listTitle: string;
  rows: { key: string; title: string; sub: string; thumb?: string | null; onOpen?: () => void }[];
  emptyText: string;
  action: { label: string; onClick: () => void };
}

/** The information behind one Home number: periods, daily activity and the latest items. */
export function StatDetails({ detail, onClose }: { detail: StatDetail | null; onClose: () => void }) {
  if (!detail) return null;
  const max = Math.max(1, ...detail.series);
  const best = Math.max(...detail.series);
  const total = detail.series.reduce((a, b) => a + b, 0);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[88dvh] max-w-md overflow-y-auto">
        <DialogHeader className="text-left">
          <DialogTitle className="text-lg font-bold">{detail.title}</DialogTitle>
          <DialogDescription>{detail.summary}</DialogDescription>
        </DialogHeader>

        <div className="flex items-end justify-between gap-3">
          <p className="text-5xl font-semibold leading-none tabular-nums">{detail.value.toLocaleString()}</p>
          {detail.pill}
        </div>

        <div className="grid grid-cols-2 gap-3">
          {detail.periods.map((p) => (
            <div key={p.label} className="rounded-lg border border-border bg-muted/50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{p.label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{p.value.toLocaleString()}</p>
            </div>
          ))}
        </div>

        <div>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{detail.seriesLabel}</p>
            <p className="text-sm text-muted-foreground">{total.toLocaleString()} total · best day {best.toLocaleString()}</p>
          </div>
          {total === 0 ? <p className="text-sm text-muted-foreground">No activity in this period.</p> : <div className="flex h-20 items-end gap-[3px]" role="img" aria-label={`${detail.seriesLabel}: ${total} total`}>
            {detail.series.map((n, i) => (
              <span
                key={i}
                className={`min-w-0 flex-1 rounded-sm ${n > 0 ? "bg-primary" : "bg-border"}`}
                style={{ height: n > 0 ? `${Math.max(10, (n / max) * 100)}%` : "3px" }}
              />
            ))}
          </div>}
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{detail.listTitle}</p>
          {detail.rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">{detail.emptyText}</p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {detail.rows.map((r) => {
                const body = (
                  <>
                    {r.thumb && <img src={r.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-11 shrink-0 rounded-md object-cover" onError={(e) => { e.currentTarget.style.display = "none"; }} />}
                    <span className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm font-semibold">{r.title}</span>
                      <span className="block truncate text-sm text-muted-foreground">{r.sub}</span>
                    </span>
                    {r.onOpen && <ArrowRight className="size-4 shrink-0 text-muted-foreground" />}
                  </>
                );
                return (
                  <li key={r.key}>
                    {r.onOpen ? (
                      <button type="button" onClick={r.onOpen} className="flex w-full items-center gap-3 p-3 hover:bg-muted/60">{body}</button>
                    ) : (
                      <div className="flex items-center gap-3 p-3">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <Button onClick={detail.action.onClick} className="w-full gap-2">{detail.action.label} <ArrowRight className="size-4" /></Button>
      </DialogContent>
    </Dialog>
  );
}
