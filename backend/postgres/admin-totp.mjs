// RFC 6238, SHA-1, 30-second ticks; secrets are never accepted from clients.
import {createHmac,timingSafeEqual} from 'node:crypto';
export function decodeTotpSecret(value){
 const s=String(value??'').toUpperCase();if(!/^[A-Z2-7]{32,64}$/.test(s))throw Error('Configure a strong base32 admin TOTP secret');
 let acc=0,bits=0;const bytes=[];for(const ch of s){acc=(acc<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(ch);bits+=5;if(bits>=8){bits-=8;bytes.push((acc>>bits)&255)}}return Buffer.from(bytes);
}
export function totpCode(secret,step){const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(step));const h=createHmac('sha1',secret).update(b).digest();const offset=h.at(-1)&15;return String((h.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0')}
export function matchTotp(secret,code,now=Date.now()){
 if(typeof code!=='string'||!/^\d{6}$/.test(code))return null;
 const step=Math.floor(now/30000);for(const candidate of [step,step-1,step+1])if(timingSafeEqual(Buffer.from(code),Buffer.from(totpCode(secret,candidate))))return candidate;return null;
}
