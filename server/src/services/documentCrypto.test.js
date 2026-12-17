import test from 'node:test';
import assert from 'node:assert/strict';
import {decryptDocumentFields,encryptDocumentFields} from './documentCrypto.js';

const key='a'.repeat(64);

test('document fields are authenticated and encrypted at rest',()=>{
  const fields={patientName:'Synthetic Test Patient',bloodGroup:'O+',doctorDetails:'Synthetic Clinician'};
  const encrypted=encryptDocumentFields(fields,key);
  assert.notEqual(encrypted,JSON.stringify(fields));
  assert.deepEqual(decryptDocumentFields(encrypted,key),fields);
});

test('document field decryption rejects tampering, wrong keys and invalid keys',()=>{
  const encrypted=encryptDocumentFields({bloodGroup:'A+'},key),bytes=Buffer.from(encrypted,'base64');
  bytes[bytes.length-1]^=1;
  assert.throws(()=>decryptDocumentFields(bytes.toString('base64'),key));
  assert.throws(()=>decryptDocumentFields(encrypted,'b'.repeat(64)));
  assert.throws(()=>encryptDocumentFields({},'short'));
});
