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
