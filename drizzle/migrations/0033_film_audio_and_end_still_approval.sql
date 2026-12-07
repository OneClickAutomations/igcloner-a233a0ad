CREATE TABLE public.film_audio_attempts(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  project_id uuid NOT NULL REFERENCES public.video_inspiration_projects(id) ON DELETE CASCADE,
  request_key uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('music','sfx')),
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'claimed' CHECK (status IN ('claimed','completed','failed')),
  billed integer NOT NULL,
  estimated_usd numeric NOT NULL,
  result jsonb,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id, request_key)
);
GRANT SELECT ON public.film_audio_attempts TO authenticated;
GRANT ALL ON public.film_audio_attempts TO service_role;
ALTER TABLE public.film_audio_attempts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owner reads film audio" ON public.film_audio_attempts FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE INDEX film_audio_attempts_project ON public.film_audio_attempts(project_id, kind, created_at DESC);

CREATE FUNCTION public.claim_film_audio(p_user uuid, p_project uuid, p_request uuid, p_kind text, p_input jsonb, p_billed integer, p_usd numeric)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.film_audio_attempts; d jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('video:' || p_user::text, 0));
  IF NOT EXISTS (SELECT 1 FROM public.video_inspiration_projects WHERE id = p_project AND user_id = p_user) THEN RAISE EXCEPTION 'Video not found'; END IF;
  SELECT * INTO a FROM public.film_audio_attempts WHERE user_id = p_user AND request_key = p_request;
  IF FOUND THEN RETURN jsonb_build_object('existing', true, 'attempt', to_jsonb(a)); END IF;
  INSERT INTO public.film_audio_attempts(user_id, project_id, request_key, kind, input, billed, estimated_usd)
    VALUES (p_user, p_project, p_request, p_kind, p_input, p_billed, p_usd) RETURNING * INTO a;
  d := public.debit_video_credits(p_user, p_billed, 'film_audio', a.id, a.id);
  IF NOT (d->>'ok')::boolean THEN RAISE EXCEPTION 'Insufficient video credits. Nothing charged'; END IF;
  RETURN jsonb_build_object('existing', false, 'attempt', to_jsonb(a));
END $$;

CREATE FUNCTION public.fail_film_audio(p_attempt uuid, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a public.film_audio_attempts;
BEGIN
  SELECT * INTO a FROM public.film_audio_attempts WHERE id = p_attempt FOR UPDATE;
  IF NOT FOUND OR a.status <> 'claimed' THEN RETURN; END IF;
  PERFORM public.refund_video_credits(a.user_id, 'film_audio', a.id, a.id);
  UPDATE public.film_audio_attempts SET status = 'failed', failure_reason = left(p_reason, 600), updated_at = now() WHERE id = a.id;
END $$;

CREATE FUNCTION public.sweep_film_audio(p_user uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT id FROM public.film_audio_attempts WHERE user_id = p_user AND status = 'claimed' AND created_at < now() - interval '10 minutes' LOOP
    PERFORM public.fail_film_audio(r.id, 'Interrupted before the audio was saved. Video credits refunded.');
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.claim_film_audio(uuid,uuid,uuid,text,jsonb,integer,numeric), public.fail_film_audio(uuid,text), public.sweep_film_audio(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_film_audio(uuid,uuid,uuid,text,jsonb,integer,numeric), public.fail_film_audio(uuid,text), public.sweep_film_audio(uuid) TO service_role;

ALTER TABLE public.storyboard_scenes ADD COLUMN end_approved_at timestamptz;