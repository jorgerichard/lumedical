PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (
 id TEXT PRIMARY KEY, firstName TEXT NOT NULL, lastName TEXT NOT NULL,
 email TEXT NOT NULL UNIQUE COLLATE NOCASE, passwordHash TEXT NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('admin','medico','kinesiologo','enfermera','quiropractico')),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
);
CREATE TABLE IF NOT EXISTS professionals (
 id TEXT PRIMARY KEY, userId TEXT UNIQUE REFERENCES users(id), firstName TEXT NOT NULL, lastName TEXT NOT NULL,
 rut TEXT NOT NULL UNIQUE, correo TEXT NOT NULL UNIQUE COLLATE NOCASE, telefono TEXT NOT NULL DEFAULT '',
 direccion TEXT NOT NULL DEFAULT '', role TEXT NOT NULL CHECK(role IN ('medico','kinesiologo','enfermera','quiropractico'))
);
CREATE TABLE IF NOT EXISTS patients (
 id TEXT PRIMARY KEY, rut TEXT NOT NULL UNIQUE, firstName TEXT NOT NULL, lastName TEXT NOT NULL,
 birthDate TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
 city TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT '', postalCode TEXT NOT NULL DEFAULT '',
 createdAt TEXT NOT NULL DEFAULT (datetime('now')), archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN(0,1))
);
CREATE TABLE IF NOT EXISTS assignments (
 patientId TEXT NOT NULL REFERENCES patients(id), professionalId TEXT NOT NULL REFERENCES professionals(id),
 PRIMARY KEY(patientId,professionalId)
);
CREATE TABLE IF NOT EXISTS appointments (
 id TEXT PRIMARY KEY, patientId TEXT NOT NULL, professionalId TEXT NOT NULL,
 appointmentDate TEXT NOT NULL, appointmentTime TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL CHECK(status IN ('scheduled','completed','cancelled')),
 FOREIGN KEY(patientId,professionalId) REFERENCES assignments(patientId,professionalId)
);
CREATE UNIQUE INDEX IF NOT EXISTS appointments_slot ON appointments(professionalId,appointmentDate,appointmentTime) WHERE status <> 'cancelled';
CREATE TABLE IF NOT EXISTS evolutions (
 id TEXT PRIMARY KEY, patientId TEXT NOT NULL, professionalId TEXT NOT NULL,
 evolutionDate TEXT NOT NULL, notes TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('active','review','completed')),
 FOREIGN KEY(patientId,professionalId) REFERENCES assignments(patientId,professionalId)
);
CREATE TABLE IF NOT EXISTS payments (
 id TEXT PRIMARY KEY, patientId TEXT NOT NULL, professionalId TEXT NOT NULL,
 amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount>0 AND amount<=1000000000),
 status TEXT NOT NULL CHECK(status IN ('pending','paid','cancelled')),
 paymentMethod TEXT NOT NULL CHECK(paymentMethod IN ('credit_card','cash','transfer')),
 description TEXT NOT NULL DEFAULT '', paymentDate TEXT,
 FOREIGN KEY(patientId,professionalId) REFERENCES assignments(patientId,professionalId)
);
CREATE TABLE IF NOT EXISTS audit_events(
 id INTEGER PRIMARY KEY, actorId TEXT NOT NULL REFERENCES users(id), action TEXT NOT NULL,
 entityType TEXT NOT NULL, entityId TEXT NOT NULL, createdAt TEXT NOT NULL DEFAULT (datetime('now'))
);
PRAGMA user_version=1;
