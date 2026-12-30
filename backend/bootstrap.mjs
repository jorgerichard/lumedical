import { openDb,createUser } from './server.mjs';
const db=openDb(process.env.DB_PATH??'kinetotal.db');
try{
 if(db.prepare('SELECT 1 FROM users WHERE role=?').get('admin'))throw new Error('Ya existe un administrador; no se sobrescribe');
 createUser(db,{firstName:process.env.ADMIN_FIRST_NAME,lastName:process.env.ADMIN_LAST_NAME,email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD},'admin');
 console.log('Administrador creado; contraseña no registrada.');
}finally{db.close()}
