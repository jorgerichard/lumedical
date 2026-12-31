-- Only run as database owner against kine_onboarding. No real clinical tables are opened.
BEGIN;
CREATE TABLE IF NOT EXISTS practice_cases (
 owner_id TEXT NOT NULL REFERENCES users(id),
 case_no SMALLINT NOT NULL CHECK(case_no BETWEEN 1 AND 5),
 stage SMALLINT NOT NULL CHECK(stage BETWEEN 1 AND 5),
 appointment_date DATE NOT NULL,
 appointment_hour SMALLINT NOT NULL CHECK(appointment_hour BETWEEN 8 AND 18),
 PRIMARY KEY(owner_id,case_no),
 UNIQUE(owner_id,appointment_date,appointment_hour)
);
INSERT INTO schema_versions(version) VALUES(7) ON CONFLICT DO NOTHING;
-- Version 8 retains all existing rows; stage 0 denotes a patient awaiting a booking.
DO $migration$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM schema_versions WHERE version=8) THEN
  ALTER TABLE practice_cases DROP CONSTRAINT practice_cases_stage_check;
  ALTER TABLE practice_cases ALTER COLUMN appointment_date DROP NOT NULL;
  ALTER TABLE practice_cases ALTER COLUMN appointment_hour DROP NOT NULL;
  ALTER TABLE practice_cases ADD CONSTRAINT practice_cases_stage_check CHECK(stage BETWEEN 0 AND 5);
  ALTER TABLE practice_cases ADD CONSTRAINT practice_cases_schedule_check CHECK(
    (stage=0 AND appointment_date IS NULL AND appointment_hour IS NULL)
    OR (stage>=1 AND appointment_date IS NOT NULL AND appointment_hour IS NOT NULL));
  INSERT INTO schema_versions(version) VALUES(8);
 END IF;
END;
$migration$;
-- Version 9 adds synthetic intake/draft fields without touching existing clinical tables.
ALTER TABLE practice_cases ADD COLUMN IF NOT EXISTS intake JSONB;
ALTER TABLE practice_cases ADD COLUMN IF NOT EXISTS evolution_note TEXT;
ALTER TABLE practice_cases ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 0;
INSERT INTO schema_versions(version) VALUES(9) ON CONFLICT DO NOTHING;
COMMIT;
