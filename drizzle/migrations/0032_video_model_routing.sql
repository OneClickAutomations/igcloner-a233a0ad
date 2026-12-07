ALTER TABLE public.storyboard_scenes DROP CONSTRAINT IF EXISTS storyboard_scenes_duration_check;
ALTER TABLE public.storyboard_scenes ADD CONSTRAINT storyboard_scenes_duration_check CHECK (duration BETWEEN 3 AND 30);
ALTER TABLE public.scene_attempts ADD COLUMN IF NOT EXISTS resolution text NOT NULL DEFAULT '720p';
ALTER TABLE public.scene_attempts ADD COLUMN IF NOT EXISTS generate_audio boolean NOT NULL DEFAULT false;
ALTER TABLE public.scene_attempts DROP CONSTRAINT IF EXISTS scene_attempts_resolution_check;
ALTER TABLE public.scene_attempts ADD CONSTRAINT scene_attempts_resolution_check CHECK (resolution IN ('480p','720p','1080p'));