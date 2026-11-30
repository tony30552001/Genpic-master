BEGIN;

ALTER TABLE uploads
  DROP CONSTRAINT IF EXISTS uploads_purpose_check;

ALTER TABLE uploads
  ADD CONSTRAINT uploads_purpose_check
  CHECK (purpose IN ('document', 'image', 'audio'));

COMMIT;
