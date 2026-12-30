import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeTotpSecret,matchTotp,totpCode} from '../admin-totp.mjs';
test('RFC 6238 SHA1 vector, time window and invalid codes',()=>{
 const secret=decodeTotpSecret('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
 assert.equal(totpCode(secret,1),'287082');assert.equal(matchTotp(secret,'287082',59000),1);
 assert.equal(matchTotp(secret,'287082',150000),null);assert.equal(matchTotp(secret,'x',59000),null);
 assert.throws(()=>decodeTotpSecret('weak'));
});
