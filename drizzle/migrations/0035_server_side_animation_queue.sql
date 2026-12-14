-- lovable-cron-fallback-reviewed: bounded queue; armed on enqueue/submit, self-unschedules when drained; the video provider has no webhook so finished clips must be polled
ALTER TABLE public.video_inspiration_projects ADD COLUMN IF NOT EXISTS animation_queue jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.inspiration_collector_has_work()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT EXISTS(SELECT 1 FROM public.scene_attempts WHERE status IN ('queued','in_progress','collecting') AND gateway_job_id IS NOT NULL)
     OR EXISTS(SELECT 1 FROM public.video_inspiration_projects WHERE jsonb_array_length(COALESCE(animation_queue->'items','[]'::jsonb))>0 AND pause_reason IS NULL)
$function$;
REVOKE EXECUTE ON FUNCTION public.inspiration_collector_has_work() FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inspiration_collector_has_work() TO service_role;

CREATE OR REPLACE FUNCTION public.arm_inspiration_collector()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$ DECLARE token text; command text; BEGIN
 IF EXISTS(SELECT 1 FROM cron.job WHERE jobname='inspiration-clip-collector') THEN RETURN; END IF;
 token:=encode(gen_random_bytes(32),'hex');
 INSERT INTO public.inspiration_collector_control(id,token_hash) VALUES(true,encode(digest(token,'sha256'),'hex')) ON CONFLICT(id) DO UPDATE SET token_hash=excluded.token_hash;
 command:=format('select case when public.inspiration_collector_has_work() then net.http_post(url:=%L,headers:=jsonb_build_object(''Content-Type'',''application/json'',''Authorization'',%L),body:=''{}''::jsonb) else cron.unschedule(''inspiration-clip-collector'')::int::bigint end', 'https://project--7f1656ba-5a1d-4863-84f5-59ed5adf1849.lovable.app/api/public/inspiration-collect','Bearer '||token);
 PERFORM cron.schedule('inspiration-clip-collector','* * * * *',command);
 END $function$;

DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM cron.job WHERE jobname='inspiration-clip-collector') THEN PERFORM cron.unschedule('inspiration-clip-collector'); END IF;
 IF public.inspiration_collector_has_work() THEN PERFORM public.arm_inspiration_collector(); END IF;
END $$;