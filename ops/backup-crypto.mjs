import { createCipheriv,createDecipheriv,randomBytes } from 'node:crypto';
import { createReadStream,createWriteStream } from 'node:fs';
import { open,stat,link,unlink,appendFile } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { randomUUID } from 'node:crypto';
import { dirname,basename,join } from 'node:path';
const magic=Buffer.from('KTBAK01'), ivLength=12, tagLength=16, headerLength=magic.length+ivLength;
const key=process.env.BACKUP_KEY;
if(!/^[0-9a-fA-F]{64}$/.test(key??''))throw Error('BACKUP_KEY must be an independent 256-bit hex key');
const secret=Buffer.from(key,'hex');
const [mode,input,output]=process.argv.slice(2);
if(!['encrypt','decrypt'].includes(mode)||!input||!output||output==='-'||input===output||(mode==='decrypt'&&input==='-'))throw Error('Usage: backup-crypto.mjs encrypt|decrypt input output (encrypt input may be stdin -)');
process.umask(0o077);
const temp=join(dirname(output),'.'+basename(output)+'.'+randomUUID()+'.tmp');
try{
 if(mode==='encrypt'){
  const iv=randomBytes(ivLength), header=Buffer.concat([magic,iv]), cipher=createCipheriv('aes-256-gcm',secret,iv);
  cipher.setAAD(header);
  const h=await open(temp,'wx',0o600);try{await h.writeFile(header)}finally{await h.close()}
  await pipeline(input==='-'?process.stdin:createReadStream(input),cipher,createWriteStream(temp,{flags:'a',mode:0o600}));
  await appendFile(temp,cipher.getAuthTag());
 }else{
  const size=(await stat(input)).size;
  if(size<=headerLength+tagLength)throw Error('Invalid encrypted file');
  const h=await open(input,'r');let header=Buffer.alloc(headerLength),tag=Buffer.alloc(tagLength);
  try{await h.read(header,0,headerLength,0);await h.read(tag,0,tagLength,size-tagLength)}finally{await h.close()}
  if(!header.subarray(0,magic.length).equals(magic))throw Error('Unknown backup format');
  const decipher=createDecipheriv('aes-256-gcm',secret,header.subarray(magic.length));
  decipher.setAAD(header);decipher.setAuthTag(tag);
  // The output becomes available only after GCM authentication succeeds.
  await pipeline(createReadStream(input,{start:headerLength,end:size-tagLength-1}),decipher,createWriteStream(temp,{flags:'wx',mode:0o600}));
 }
 // Atomic exclusive publication; never overwrite an existing backup or restored dump.
 await link(temp,output);
 console.log(mode==='encrypt'?'Encrypted backup written':'Authenticated backup decrypted');
}catch(e){console.error('Backup operation failed; no output published');process.exitCode=1}
finally{secret.fill(0);await unlink(temp).catch(()=>{})}
