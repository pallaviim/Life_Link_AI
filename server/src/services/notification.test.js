import test from 'node:test';
import assert from 'node:assert/strict';
import { deliverExternal, providerFetch } from './notification.js';

test('external channels report unconfigured instead of claiming delivery', async () => {
  const names=['FCM_SERVICE_ACCOUNT_JSON','SMTP_HOST','SMTP_PORT','SMTP_USER','SMTP_PASSWORD','SMTP_FROM','TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM'];
  const saved=Object.fromEntries(names.map(name=>[name,process.env[name]]));
  try {
    for(const name of names)delete process.env[name];
    const result=await deliverExternal({email:'test@example.invalid',phone:'+10000000000',deviceTokens:['test-token'],notificationPreferences:{email:true,sms:true,push:true}},'test notification','test-request');
    assert.deepEqual(result.map(x=>[x.channel,x.status]),[['fcm','unconfigured'],['email','unconfigured'],['sms','unconfigured']]);
    assert.ok(result.every(x=>!x.deliveredAt));
  } finally {
    for(const [name,value] of Object.entries(saved)){if(value===undefined)delete process.env[name];else process.env[name]=value}
  }
});

test('provider send failures are not blindly retried and response details are redacted',async()=>{
  let calls=0;
  await assert.rejects(providerFetch('https://provider.invalid/send',{},async()=>{calls++;throw new Error('socket failed with https://private.invalid/token?secret=value')}),/Provider connection failed/);
  assert.equal(calls,1);
  await assert.rejects(providerFetch('https://provider.invalid/send',{},async()=>({ok:false,status:503,text:async()=> 'private body'})),/Provider HTTP 503/);
});
