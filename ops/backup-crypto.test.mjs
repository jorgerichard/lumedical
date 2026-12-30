import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,readFile,writeFile,rm,stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const script=fileURLToPath(new URL('./backup-crypto.mjs',import.meta.url));
test('respaldo cifrado y autenticado, rechazo alteración/clave, no sobrescritura',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'kt-bak-'));try{
  const key=randomBytes(32).toString('hex'),src=join(dir,'src'),enc=join(dir,'dump.enc'),out=join(dir,'restored'),data=randomBytes(128*1024);
  const call=(m,i,o,k=key)=>spawnSync(process.execPath,[script,m,i,o],{env:{...process.env,BACKUP_KEY:k},encoding:'utf8'});
  await writeFile(src,data,{mode:0o600});
  assert.equal(call('encrypt',src,enc).status,0);assert.equal((await stat(enc)).mode&0o777,0o600);
  assert.notDeepEqual(await readFile(enc),data);
  assert.equal(call('decrypt',enc,out).status,0);assert.deepEqual(await readFile(out),data);
  assert.notEqual(call('encrypt',src,enc).status,0);assert.notEqual(call('decrypt',enc,out).status,0);
  const corrupt=join(dir,'corrupt.enc'),bytes=await readFile(enc);bytes[100]^=1;await writeFile(corrupt,bytes);
  const bad=join(dir,'bad');assert.notEqual(call('decrypt',corrupt,bad).status,0);await assert.rejects(stat(bad));
  const wrong=join(dir,'wrong');assert.notEqual(call('decrypt',enc,wrong,randomBytes(32).toString('hex')).status,0);await assert.rejects(stat(wrong));
 }finally{await rm(dir,{recursive:true,force:true})}
});
