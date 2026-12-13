CREATE UNIQUE INDEX IF NOT EXISTS analyses_one_running_per_link
  ON public.analyses (user_id, instagram_url)
  WHERE analysis_status = 'processing' AND (evidence->>'sourceAnalysisId') IS NULL;

CREATE OR REPLACE FUNCTION public.sweep_stale_analyses(p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r record; v_count integer := 0; v_refunded integer := 0; v_res jsonb;
BEGIN
  FOR r IN
    UPDATE public.analyses
       SET analysis_status = 'failed',
           error_message = 'This analysis stopped responding and was cancelled. Your credits were refunded.',
           last_progress_at = now()
     WHERE (p_user_id IS NULL OR user_id = p_user_id)
       AND analysis_status = 'processing'
       AND last_progress_at < now() - interval '60 minutes'
    RETURNING id, user_id, pending_attempt_id, pending_charge_amount
  LOOP
    v_count := v_count + 1;
    IF r.pending_attempt_id IS NOT NULL AND COALESCE(r.pending_charge_amount, 0) > 0 THEN
      v_res := public.refund_credits(r.user_id, r.pending_charge_amount, 'analysis', r.pending_attempt_id, r.pending_attempt_id);
      IF (v_res->>'ok')::boolean THEN v_refunded := v_refunded + 1; END IF;
    END IF;
    UPDATE public.analyses SET pending_attempt_id = NULL, pending_charge_amount = NULL WHERE id = r.id;
  END LOOP;
  RETURN jsonb_build_object('swept', v_count, 'refunded', v_refunded);
END; $function$;