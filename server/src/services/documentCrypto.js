import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';

function keyBytes(keyHex){
  if(typeof keyHex!=='string'||!/^[a-f0-9]{64}$/i.test(keyHex))throw new Error('Document encryption key must be 32 bytes encoded as 64 hexadecimal characters');
  return Buffer.from(keyHex,'hex');
}

export function encryptDocumentFields(value,keyHex=process.env.DOCUMENT_ENCRYPTION_KEY){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',keyBytes(keyHex),iv);
  const encrypted=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
}

export function decryptDocumentFields(payload,keyHex=process.env.DOCUMENT_ENCRYPTION_KEY){
  const bytes=Buffer.from(String(payload||''),'base64');
  if(bytes.length<29)throw new Error('Encrypted document fields are damaged');
  const decipher=createDecipheriv('aes-256-gcm',keyBytes(keyHex),bytes.subarray(0,12));
  decipher.setAuthTag(bytes.subarray(12,28));
  const clear=Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8');
  return JSON.parse(clear);
}
