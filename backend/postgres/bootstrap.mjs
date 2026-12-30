import { openDb,createUser } from './server.mjs';
const db=await openDb();
try {
 if((await db.query('SELECT 1 FROM users WHERE role=\'admin\'')).rowCount)throw Error('Administrador ya existe; operación detenida');
 await createUser(db,{firstName:process.env.ADMIN_FIRST_NAME,lastName:process.env.ADMIN_LAST_NAME,email:process.env.ADMIN_EMAIL,password:process.env.ADMIN_PASSWORD},'admin');
 console.log('Administrador de laboratorio creado');
}finally{await db.end()}
