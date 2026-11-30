BEGIN;

ALTER TABLE video_models
  ADD COLUMN IF NOT EXISTS pricing_usd jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(pricing_usd) = 'object');

ALTER TABLE video_models
  DROP COLUMN IF EXISTS price_per_second_usd;

COMMIT;
