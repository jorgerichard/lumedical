-- Never migrated by the deployed application; disposable synthetic integration database only.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'kine_clinical_lab' THEN RAISE EXCEPTION 'Candidate database is restricted to an isolated laboratory'; END IF;
END; $$;
CREATE SCHEMA IF NOT EXISTS clinical_candidate;
CREATE TABLE IF NOT EXISTS clinical_candidate.patients(
 id TEXT PRIMARY KEY, rut TEXT NOT NULL UNIQUE, name TEXT NOT NULL, address TEXT NOT NULL,
 insurance TEXT NOT NULL CHECK(insurance IN ('Fonasa','Isapre','Particular','Otra','No informada')),
 diagnosis TEXT NOT NULL, reason TEXT NOT NULL, medications TEXT NOT NULL,
 professional_id TEXT NOT NULL REFERENCES public.professionals(id),
 registered_by TEXT NOT NULL REFERENCES public.users(id),
 registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE(id,professional_id)
);
CREATE TABLE IF NOT EXISTS clinical_candidate.appointments(
 id TEXT PRIMARY KEY, patient_id TEXT NOT NULL, professional_id TEXT NOT NULL,
 appointment_date DATE NOT NULL, appointment_time TIME NOT NULL,
 duration INTEGER NOT NULL CHECK(duration BETWEEN 15 AND 180 AND duration%15=0),
 stage TEXT NOT NULL DEFAULT 'scheduled' CHECK(stage IN ('scheduled','documented','closed')),
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0),
 FOREIGN KEY(patient_id,professional_id) REFERENCES clinical_candidate.patients(id,professional_id),
 CHECK(appointment_time + duration * interval '1 minute' > appointment_time),
 EXCLUDE USING gist (professional_id WITH =,(tsrange(appointment_date+appointment_time,appointment_date+appointment_time+duration*interval '1 minute','[)')) WITH &&),
 EXCLUDE USING gist (patient_id WITH =,(tsrange(appointment_date+appointment_time,appointment_date+appointment_time+duration*interval '1 minute','[)')) WITH &&)
);
CREATE TABLE IF NOT EXISTS clinical_candidate.evolution_versions(
 appointment_id TEXT NOT NULL REFERENCES clinical_candidate.appointments(id),
 revision INTEGER NOT NULL CHECK(revision>=1), notes TEXT NOT NULL CHECK(char_length(notes) BETWEEN 1 AND 8000),
 author_id TEXT NOT NULL REFERENCES public.users(id),
 recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(appointment_id,revision)
);
CREATE TABLE IF NOT EXISTS clinical_candidate.epicrises(
 appointment_id TEXT PRIMARY KEY REFERENCES clinical_candidate.appointments(id),
 author_id TEXT NOT NULL REFERENCES public.users(id),
 finalized_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 snapshot JSONB NOT NULL
);
CREATE OR REPLACE FUNCTION clinical_candidate.reject_history_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Clinical history is append-only' USING ERRCODE='23514'; END;
$$;
DROP TRIGGER IF EXISTS immutable_evolution ON clinical_candidate.evolution_versions;
CREATE TRIGGER immutable_evolution BEFORE UPDATE OR DELETE ON clinical_candidate.evolution_versions FOR EACH ROW EXECUTE FUNCTION clinical_candidate.reject_history_change();
DROP TRIGGER IF EXISTS immutable_epicrisis ON clinical_candidate.epicrises;
CREATE TRIGGER immutable_epicrisis BEFORE UPDATE OR DELETE ON clinical_candidate.epicrises FOR EACH ROW EXECUTE FUNCTION clinical_candidate.reject_history_change();
COMMIT;
