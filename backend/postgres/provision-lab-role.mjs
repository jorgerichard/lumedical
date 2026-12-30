import { openDb } from './server.mjs';
const password=process.env.APP_DB_PASSWORD;
if(!/^[0-9a-f]{64}$/.test(password??''))throw Error('APP_DB_PASSWORD must be generated 64-character hex value');
const url=new URL(process.env.DATABASE_URL);
const onboarding=process.env.KINE_ONBOARDING==='1';
if(url.pathname!==(onboarding?'/kine_onboarding':'/kine_lab'))throw Error('Provisioning only for matching isolated DB');
const db=await openDb();
try {
 const c=await db.connect();
 try {
  await c.query('BEGIN');
  if((await c.query("SELECT 1 FROM pg_roles WHERE rolname='kine_app'")).rowCount)throw Error('kine_app already exists; do not replace credentials implicitly');
  // password is strictly validated hex, fixed role identifier; no untrusted SQL identifier.
  await c.query("CREATE ROLE kine_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '"+password+"'");
  await c.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  const dbName=onboarding?'kine_onboarding':'kine_lab';
  await c.query('REVOKE ALL ON DATABASE '+dbName+' FROM PUBLIC; GRANT CONNECT ON DATABASE '+dbName+' TO kine_app; GRANT USAGE ON SCHEMA public TO kine_app');
  await c.query('GRANT SELECT ON schema_versions TO kine_app');
  if(onboarding){await c.query('GRANT SELECT,INSERT,UPDATE ON users,sessions,professionals,admin_setup TO kine_app');await c.query('GRANT SELECT ON onboarding_invite_budget TO kine_app');}else{await c.query('GRANT SELECT,INSERT,UPDATE ON users,sessions,patients,professionals,appointments,evolutions,payments,reports TO kine_app');await c.query('GRANT SELECT,INSERT,DELETE ON assignments TO kine_app');}
  await c.query('GRANT INSERT ON audit_events TO kine_app; GRANT USAGE ON SEQUENCE audit_events_id_seq TO kine_app');
  await c.query('COMMIT');
  console.log('Runtime role provisioned; audit append-only, no DDL or administrator privileges');
 }catch(e){await c.query('ROLLBACK');throw e}finally{c.release()}
}finally{await db.end()}
