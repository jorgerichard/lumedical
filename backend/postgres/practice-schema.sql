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
COMMIT;
