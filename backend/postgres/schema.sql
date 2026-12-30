BEGIN;
CREATE TABLE IF NOT EXISTS schema_versions(version INTEGER PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, firstName TEXT NOT NULL, lastName TEXT NOT NULL,
 email TEXT NOT NULL UNIQUE CHECK(email=lower(email)), passwordHash TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('admin','medico','kinesiologo','enfermera','quiropractico')),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS sessions(
 tokenHash TEXT PRIMARY KEY, userId TEXT NOT NULL REFERENCES users(id), expiresAt TIMESTAMPTZ NOT NULL,
 revokedAt TIMESTAMPTZ, createdAt TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(userId);
CREATE TABLE IF NOT EXISTS professionals (
 id TEXT PRIMARY KEY, userId TEXT UNIQUE REFERENCES users(id), firstName TEXT NOT NULL,lastName TEXT NOT NULL,
 rut TEXT NOT NULL UNIQUE,correo TEXT NOT NULL UNIQUE CHECK(correo=lower(correo)),telefono TEXT NOT NULL DEFAULT '',
 direccion TEXT NOT NULL DEFAULT '',role TEXT NOT NULL CHECK(role IN ('medico','kinesiologo','enfermera','quiropractico'))
);
CREATE TABLE IF NOT EXISTS patients (
 id TEXT PRIMARY KEY,rut TEXT NOT NULL UNIQUE,firstName TEXT NOT NULL,lastName TEXT NOT NULL,
 birthDate DATE NOT NULL,phone TEXT NOT NULL,address TEXT NOT NULL DEFAULT '',city TEXT NOT NULL DEFAULT '',
 state TEXT NOT NULL DEFAULT '',postalCode TEXT NOT NULL DEFAULT '',createdAt TIMESTAMPTZ NOT NULL DEFAULT now(),
 archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1))
);
CREATE TABLE IF NOT EXISTS assignments (
 patientId TEXT NOT NULL REFERENCES patients(id),professionalId TEXT NOT NULL REFERENCES professionals(id),
 PRIMARY KEY(patientId,professionalId)
);
CREATE INDEX IF NOT EXISTS assignments_professional ON assignments(professionalId,patientId);
CREATE TABLE IF NOT EXISTS appointments (
 id TEXT PRIMARY KEY,patientId TEXT NOT NULL,professionalId TEXT NOT NULL,
 appointmentDate DATE NOT NULL,appointmentTime TIME(0) NOT NULL,reason TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL CHECK(status IN ('scheduled','completed','cancelled')),
 FOREIGN KEY(patientId,professionalId) REFERENCES assignments(patientId,professionalId)
);
CREATE UNIQUE INDEX IF NOT EXISTS appointments_slot ON appointments(professionalId,appointmentDate,appointmentTime) WHERE status<>'cancelled';
CREATE INDEX IF NOT EXISTS appointments_patient ON appointments(patientId);
CREATE TABLE IF NOT EXISTS evolutions (
 id TEXT PRIMARY KEY,patientId TEXT NOT NULL,professionalId TEXT NOT NULL,
 evolutionDate DATE NOT NULL,notes TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('active','review','completed')),
 FOREIGN KEY(patientId,professionalId) REFERENCES assignments(patientId,professionalId)
);
CREATE INDEX IF NOT EXISTS evolutions_professional ON evolutions(professionalId);
CREATE TABLE IF NOT EXISTS payments (
 id TEXT PRIMARY KEY,patientId TEXT NOT NULL,professionalId TEXT NOT NULL,amount INTEGER NOT NULL CHECK(amount>0 AND amount<=1000000000),
 status TEXT NOT NULL CHECK(status IN ('pending','paid','cancelled')),
 paymentMethod TEXT NOT NULL CHECK(paymentMethod IN ('credit_card','cash','transfer')),description TEXT NOT NULL DEFAULT '',
 paymentDate DATE, CHECK((status='paid')=(paymentDate IS NOT NULL)),
 FOREIGN KEY(patientId,professionalId) REFERENCES assignments(patientId,professionalId)
);
CREATE INDEX IF NOT EXISTS payments_professional ON payments(professionalId);
CREATE TABLE IF NOT EXISTS audit_events (
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actorId TEXT NOT NULL REFERENCES users(id),
 action TEXT NOT NULL,entityType TEXT NOT NULL,entityId TEXT NOT NULL,createdAt TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO schema_versions(version) VALUES(1) ON CONFLICT DO NOTHING;
COMMIT;
BEGIN;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS inviteHash TEXT;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS inviteExpiresAt TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS professionals_invite_hash ON professionals(inviteHash) WHERE inviteHash IS NOT NULL;
CREATE TABLE IF NOT EXISTS reports (
 id TEXT PRIMARY KEY, patientId TEXT NOT NULL, professionalId TEXT NOT NULL,
 reportName TEXT NOT NULL CHECK(length(reportName) BETWEEN 1 AND 200),
 reportType TEXT NOT NULL CHECK(reportType IN ('assessment','evolution','discharge')),
 startDate DATE NOT NULL, endDate DATE NOT NULL CHECK(endDate>=startDate),
 description TEXT NOT NULL CHECK(length(description) BETWEEN 1 AND 12000),
 status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','final')),
 createdAt TIMESTAMPTZ NOT NULL DEFAULT now(), finalizedAt TIMESTAMPTZ,
 CHECK((status='final')=(finalizedAt IS NOT NULL)),
 FOREIGN KEY(patientId,professionalId) REFERENCES assignments(patientId,professionalId)
);
CREATE INDEX IF NOT EXISTS reports_professional ON reports(professionalId,patientId);
CREATE OR REPLACE FUNCTION protect_final_report() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status='final' THEN RAISE EXCEPTION 'Final report immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS reports_final_guard ON reports;
CREATE TRIGGER reports_final_guard BEFORE UPDATE ON reports FOR EACH ROW EXECUTE FUNCTION protect_final_report();
INSERT INTO schema_versions(version) VALUES(2) ON CONFLICT DO NOTHING;
COMMIT;
BEGIN;
-- Clinical lab assumes one-hour slots for legacy synthetic appointments.
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS durationMinutes INTEGER NOT NULL DEFAULT 60 CHECK(durationMinutes BETWEEN 15 AND 180 AND durationMinutes%15=0);
CREATE EXTENSION IF NOT EXISTS btree_gist;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='appointments_professional_overlap' AND conrelid='appointments'::regclass) THEN
  ALTER TABLE appointments ADD CONSTRAINT appointments_professional_overlap EXCLUDE USING gist
    (professionalId WITH =, tsrange(appointmentDate+appointmentTime, appointmentDate+appointmentTime+durationMinutes*interval '1 minute','[)') WITH &&) WHERE (status<>'cancelled');
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='appointments_patient_overlap' AND conrelid='appointments'::regclass) THEN
  ALTER TABLE appointments ADD CONSTRAINT appointments_patient_overlap EXCLUDE USING gist
    (patientId WITH =, tsrange(appointmentDate+appointmentTime, appointmentDate+appointmentTime+durationMinutes*interval '1 minute','[)') WITH &&) WHERE (status<>'cancelled');
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='appointments_same_day' AND conrelid='appointments'::regclass) THEN
  ALTER TABLE appointments ADD CONSTRAINT appointments_same_day CHECK(appointmentDate+appointmentTime+durationMinutes*interval '1 minute'<=appointmentDate+interval '1 day');
 END IF;
END $$;
ALTER TABLE reports ADD COLUMN IF NOT EXISTS reportSnapshot JSONB;
DROP TRIGGER IF EXISTS reports_final_guard ON reports;
UPDATE reports r SET reportSnapshot=jsonb_build_object('patient',p.firstName||' '||p.lastName,'professional',pr.firstName||' '||pr.lastName,'professionalRut',pr.rut)
FROM patients p, professionals pr WHERE r.status='final' AND r.reportSnapshot IS NULL AND p.id=r.patientId AND pr.id=r.professionalId;
CREATE TRIGGER reports_final_guard BEFORE UPDATE ON reports FOR EACH ROW EXECUTE FUNCTION protect_final_report();
INSERT INTO schema_versions(version) VALUES(3) ON CONFLICT DO NOTHING;
COMMIT;
BEGIN;
-- Historical unlinked records remain intact; only new integrated records acquire the relationship.
CREATE UNIQUE INDEX IF NOT EXISTS appointments_identity ON appointments(id,patientId,professionalId);
ALTER TABLE evolutions ADD COLUMN IF NOT EXISTS appointmentId TEXT;
ALTER TABLE evolutions ADD COLUMN IF NOT EXISTS treatmentPerformed TEXT;
ALTER TABLE evolutions ADD COLUMN IF NOT EXISTS followupPlan TEXT;
ALTER TABLE evolutions ADD COLUMN IF NOT EXISTS recordedAt TIMESTAMPTZ;
ALTER TABLE payments ADD COLUMN IF NOT EXISTS appointmentId TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS evolutions_one_care ON evolutions(appointmentId) WHERE appointmentId IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS payments_one_care ON payments(appointmentId) WHERE appointmentId IS NOT NULL;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='evolutions_appointment_identity' AND conrelid='evolutions'::regclass) THEN
  ALTER TABLE evolutions ADD CONSTRAINT evolutions_appointment_identity FOREIGN KEY(appointmentId,patientId,professionalId) REFERENCES appointments(id,patientId,professionalId);
  ALTER TABLE evolutions ADD CONSTRAINT evolutions_linked_complete CHECK(appointmentId IS NULL OR (status='completed' AND treatmentPerformed IS NOT NULL AND length(trim(treatmentPerformed))>0 AND recordedAt IS NOT NULL));
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='payments_appointment_identity' AND conrelid='payments'::regclass) THEN
  ALTER TABLE payments ADD CONSTRAINT payments_appointment_identity FOREIGN KEY(appointmentId,patientId,professionalId) REFERENCES appointments(id,patientId,professionalId);
 END IF;
END $$;
CREATE OR REPLACE FUNCTION protect_linked_evolution() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.appointmentId IS NOT NULL THEN RAISE EXCEPTION 'Linked evolution immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS evolution_linked_guard ON evolutions;
CREATE TRIGGER evolution_linked_guard BEFORE UPDATE ON evolutions FOR EACH ROW EXECUTE FUNCTION protect_linked_evolution();
CREATE OR REPLACE FUNCTION protect_linked_payment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.appointmentId IS NOT NULL AND (OLD.appointmentId IS DISTINCT FROM NEW.appointmentId OR OLD.status<>'pending') THEN
  RAISE EXCEPTION 'Linked payment immutable' USING ERRCODE='23514';
 END IF;
 IF NEW.appointmentId IS NOT NULL AND NOT EXISTS(SELECT 1 FROM appointments a JOIN evolutions e ON e.appointmentId=a.id WHERE a.id=NEW.appointmentId AND a.status='completed') THEN
  RAISE EXCEPTION 'Payment requires completed and documented care' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS payment_linked_guard ON payments;
CREATE TRIGGER payment_linked_guard BEFORE INSERT OR UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION protect_linked_payment();
CREATE OR REPLACE FUNCTION protect_care_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.status<>'scheduled' THEN RAISE EXCEPTION 'Closed appointment immutable' USING ERRCODE='23514'; END IF;
 IF NEW.status='completed' AND NOT EXISTS(SELECT 1 FROM evolutions WHERE appointmentId=NEW.id AND status='completed') THEN
  RAISE EXCEPTION 'Clinical documentation required' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS appointment_care_guard ON appointments;
CREATE TRIGGER appointment_care_guard BEFORE UPDATE ON appointments FOR EACH ROW EXECUTE FUNCTION protect_care_completion();
INSERT INTO schema_versions(version) VALUES(4) ON CONFLICT DO NOTHING;
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfaLastStep BIGINT;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS inviteDelivery TEXT CHECK(inviteDelivery IN ('manual','accepted','failed','uncertain'));
INSERT INTO schema_versions(version) VALUES(5) ON CONFLICT DO NOTHING;
CREATE OR REPLACE VIEW onboarding_invite_budget AS SELECT
 count(*) FILTER (WHERE createdAt>now()-interval '24 hours')::int daily,
 count(*) FILTER (WHERE createdAt>now()-interval '1 hour')::int hourly
 FROM audit_events WHERE action='issue_invitation';
CREATE TABLE IF NOT EXISTS admin_setup (
 id INTEGER PRIMARY KEY CHECK(id=1), email TEXT NOT NULL,
 tokenHash TEXT NOT NULL, expiresAt TIMESTAMPTZ NOT NULL, generation TEXT NOT NULL,
 delivery TEXT NOT NULL CHECK(delivery IN ('pending','accepted','failed','uncertain')),
 consumedAt TIMESTAMPTZ
);
INSERT INTO schema_versions(version) VALUES(6) ON CONFLICT DO NOTHING;
COMMIT;
