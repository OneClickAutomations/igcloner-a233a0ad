import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { advanceAnalysis } from "@/lib/analyze.functions";
import { CREDIT_BALANCE_KEY } from "@/lib/credits";

/**
 * Keeps unfinished post analyses moving from anywhere in the app. An analysis only advances while
 * something asks for its next stage, so when the owner comes back (reopens the app, switches back
 * on a phone, reloads) any job they left behind carries on from its last saved stage. The server's
 * stage lease means this never doubles work that the Create screen is already driving.
 */
export function AnalysisResumer({ userId }: { userId: string }) {
  const advance = useServerFn(advanceAnalysis);
  const qc = useQueryClient();
  useEffect(() => {
    let live = true, running = false;
    const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
    const run = async () => {
      if (running || document.hidden) return;
      running = true;
      try {
        const { data } = await supabase.from("analyses").select("id").eq("user_id", userId).eq("analysis_status", "processing").order("created_at", { ascending: false }).limit(3);
        for (const row of data ?? []) {
          let errors = 0;
          while (live && !document.hidden) {
            try {
              const res = await advance({ data: { analysisId: row.id } });
              errors = 0;
              if (res.status !== "processing") {
                qc.invalidateQueries({ queryKey: ["writing-source", row.id] });
                qc.invalidateQueries({ queryKey: ["creation-sources"] });
                qc.invalidateQueries({ queryKey: CREDIT_BALANCE_KEY });
                break;
              }
            } catch { if (++errors > 5) break; }
            await pause(3000);
          }
        }
      } catch { /* try again on the next visit */ } finally { running = false; }
    };
    const onVisible = () => { if (!document.hidden) void run(); };
    void run();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onVisible);
    const timer = setInterval(() => void run(), 60_000);
    return () => { live = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("online", onVisible); };
  }, [userId, advance, qc]);
  return null;
}
