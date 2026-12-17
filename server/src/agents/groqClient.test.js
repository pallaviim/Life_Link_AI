import test from 'node:test';
import assert from 'node:assert/strict';
import { GroqError, groqCompletion, groqStructuredIntent } from './groqClient.js';

const response=(status,body)=>({ok:status>=200&&status<300,status,json:async()=>body});

test('sends the configured model and parses structured JSON through Groq format',async()=>{
  let sent;
  const intent=await groqStructuredIntent({apiKey:'test-key',model:'test-model',messages:[],fetchImpl:async(_url,options)=>{sent=JSON.parse(options.body);return response(200,{choices:[{message:{content:'{"task":"safe"}'}}]})}},x=>x.task==='safe'?x:null);
  assert.equal(sent.model,'test-model');assert.deepEqual(sent.response_format,{type:'json_object'});assert.deepEqual(intent,{task:'safe'});
});

test('invalid model JSON and unsupported structures are rejected',async()=>{
  await assert.rejects(groqStructuredIntent({apiKey:'x',model:'m',messages:[],fetchImpl:async()=>response(200,{choices:[{message:{content:'not-json'}}]})},()=>null),e=>e instanceof GroqError&&e.kind==='returned invalid structured output');
  await assert.rejects(groqStructuredIntent({apiKey:'x',model:'m',messages:[],fetchImpl:async()=>response(200,{choices:[{message:{content:'{}'}}]})},()=>null),e=>e instanceof GroqError&&e.kind==='returned unsupported structured output');
});

test('provider rate limits, failures and timeouts become safe typed errors',async()=>{
  await assert.rejects(groqCompletion({apiKey:'x',model:'m',messages:[],fetchImpl:async()=>response(429,{})}),e=>e.kind==='rate limited');
  await assert.rejects(groqCompletion({apiKey:'x',model:'m',messages:[],fetchImpl:async()=>response(503,{})}),e=>e.kind==='HTTP 503');
  await assert.rejects(groqCompletion({apiKey:'x',model:'m',messages:[],fetchImpl:async()=>{throw Object.assign(new Error('aborted'),{name:'TimeoutError'})}}),e=>e.kind==='timeout');
  assert.equal(await groqCompletion({apiKey:'',model:'m',messages:[],fetchImpl:async()=>{throw new Error('must not call')}}),null);
});
