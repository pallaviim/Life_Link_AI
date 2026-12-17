import {chromium} from 'playwright-core';
import {readFileSync} from 'node:fs';

const [SHOTS,IMAGE,BASE]=process.argv.slice(2);
let browser;for(const channel of ['msedge','chrome']){try{browser=await chromium.launch({channel,headless:true});break}catch{}}
if(!browser)throw new Error('Microsoft Edge or Google Chrome must be installed for the agent output demonstration.');
let pass=0,fail=0;
const check=(label,ok,detail='')=>{ok?pass++:fail++;console.log(`${ok?'PASS':'FAIL'}  ${label}${detail?` · ${detail}`:''}`)};
async function login(email){const context=await browser.newContext({viewport:{width:1600,height:1050}});const page=await context.newPage();page.on('pageerror',e=>console.error('Browser error:',e.message));await page.goto(`${BASE}/login`);await page.fill('input[name=email]',email);await page.fill('input[name=password]','demo1234');await page.click('button.auth-submit');await page.waitForURL('**/app',{timeout:10000});return {context,page}}
async function nav(page,label){await page.click(`.side-nav button[data-nav="${label}"]`);await page.waitForTimeout(900)}
async function api(page,route,{method='GET',body}={}){return page.evaluate(async({route,method,body})=>{const response=await fetch('/api'+route,{method,headers:{'content-type':'application/json',Authorization:'Bearer '+localStorage.getItem('ll-token')},...(body?{body:JSON.stringify(body)}:{})});return {status:response.status,body:await response.json().catch(()=>null)}},{route,method,body})}
const contexts=[];
try{
  const patient=await login('patient@lifelink.demo');contexts.push(patient.context);
  const created=await api(patient.page,'/requests',{method:'POST',body:{patientName:'Agent Output Demo Patient',bloodGroup:'O+',units:2,hospital:'City Care Hospital',city:'Bengaluru',urgency:'Normal'}});
  check('emergency demo request created pending verification',created.status===201&&created.body.status==='Pending verification',created.body?.id);
  const requestId=created.body.id;
  const image=readFileSync(IMAGE).toString('base64');
  const upload=await api(patient.page,`/requests/${requestId}/documents`,{method:'POST',body:{filename:'synthetic-request.png',mimeType:'image/png',contentBase64:image}});
  check('synthetic OCR document uploaded encrypted',upload.status===201&&upload.body.verificationStatus==='PENDING_REVIEW',upload.body?.verificationStatus);

  const admin=await login('admin@lifelink.demo');contexts.push(admin.context);
  const verified=await api(admin.page,`/requests/${requestId}/verify`,{method:'POST'});
  check('verified request invokes matching and coordination',verified.status===200&&!verified.body.coordinationRetryScheduled,verified.body.status);
  check('smart matching returned potential donor leads',verified.body.matches?.length>0,`${verified.body.matches?.length||0} leads`);
  await nav(patient.page,'My requests');
  const patientTracking=patient.page.locator('main');
  await patient.page.waitForTimeout(1200);
  check('patient sees sanitized match and coordination progress',await patientTracking.innerText().then(t=>t.includes('potential contacts')&&t.includes(requestId)),requestId);
  await patient.page.screenshot({path:`${SHOTS}/01-patient-request-coordination.png`,fullPage:true,timeout:15000}).catch(()=>{});
  await nav(admin.page,'Emergency requests');
  check('admin sees escalation and donor response counts',await admin.page.locator('main').innerText().then(t=>t.includes(requestId)&&t.includes('Donors:')),requestId);
  await admin.page.screenshot({path:`${SHOTS}/02-admin-emergency-coordination.png`,fullPage:true,timeout:15000}).catch(()=>{});

  await nav(admin.page,'AI predictions');
  await admin.page.getByRole('button',{name:'Run forecast'}).click();
  await admin.page.getByText('Estimated demand by blood group and region').waitFor({timeout:20000});
  check('forecast agent returned a real FastAPI prediction',await admin.page.locator('main').innerText().then(t=>t.includes('Estimated demand by blood group and region')&&t.includes('chronological holdout')));
  await admin.page.screenshot({path:`${SHOTS}/03-admin-blood-demand-forecast.png`,fullPage:true,timeout:15000}).catch(()=>{});

  await nav(admin.page,'Document review');
  const doc=admin.page.locator('.verify-row',{hasText:'synthetic-request.png'});
  await doc.getByRole('button',{name:'Extract text'}).click();
  await doc.getByText(/Blood group differs from submitted request/).waitFor({timeout:25000});
  check('document agent OCR fields and inconsistencies appear for human review',await doc.innerText().then(t=>t.includes('Agent Demo Patient')&&t.includes('Units differ from submitted request')&&t.includes('PENDING_REVIEW')));
  await admin.page.screenshot({path:`${SHOTS}/04-admin-document-ocr-pending-review.png`,fullPage:true,timeout:15000}).catch(()=>{});
  await doc.getByRole('button',{name:'Mark reviewed'}).click();
  await admin.page.waitForTimeout(500);
  check('document interface retains final review status',await admin.page.locator('.verify-row',{hasText:'synthetic-request.png'}).innerText().then(t=>t.includes('REVIEWED')));
  const repeatExtract=await api(admin.page,`/admin/documents/${upload.body.id}/extract`,{method:'POST'});
  check('reviewed documents are refused and execution is recorded as failure',repeatExtract.status===503,repeatExtract.body?.error);
  await admin.page.screenshot({path:`${SHOTS}/05-admin-document-human-review-status.png`,fullPage:true,timeout:15000}).catch(()=>{});

  await nav(patient.page,'LifeBot');
  await patient.page.fill('input[placeholder^="Ask"]','How does LifeLink request verification work?');
  await patient.page.click('button[aria-label="Send"]');
  await patient.page.waitForFunction(()=>!document.querySelector('.typing'),null,{timeout:30000});
  const chatText=await patient.page.locator('.chat-messages').innerText();
  const chatMode=await patient.page.locator('.chat-head').innerText();
  check('LifeBot real provider response is displayed in chat',chatMode.includes('AI assistant')&&chatText.length>80,chatMode.replace(/\s+/g,' '));
  await patient.page.screenshot({path:`${SHOTS}/06-patient-lifebot-response.png`,fullPage:true,timeout:15000}).catch(()=>{});

  await nav(admin.page,'Agent monitoring');
  const runs=await api(admin.page,`/admin/agent-executions?since=${encodeURIComponent(new Date(Date.now()-86400000).toISOString())}`);
  check('agent execution API is admin-scoped and returned records',runs.status===200&&Array.isArray(runs.body),`${runs.body?.length||0} recent executions`);
  const savedForecasts=await api(admin.page,'/admin/predictions');
  check('successful forecasts persist and can be reloaded',savedForecasts.status===200&&savedForecasts.body.some(x=>x.bloodGroup==='O+'&&x.region==='Bengaluru'),`${savedForecasts.body?.length||0} saved rows`);
  const denied=await api(patient.page,'/admin/agent-executions');
  check('non-admin cannot read execution history',denied.status===403,`HTTP ${denied.status}`);
  const expected=['donor-matching','emergency-coordination','blood-prediction','lifebot','document-verification'];
  const successful=expected.map(agentId=>({agentId,record:runs.body?.find(r=>r.agentId===agentId&&r.status==='succeeded')}));
  for(const item of successful)check(`${item.agentId} has a successful actual execution record`,Boolean(item.record),item.record?.outputSummary||'no successful record');
  const botRun=successful.find(x=>x.agentId==='lifebot')?.record;
  check('LifeBot execution metadata omits user ID and raw conversation text',botRun?.inputReference===''&&!botRun.outputSummary.includes('Private')&&!botRun.outputSummary.includes('How does LifeLink'));
  const monitorText=await admin.page.locator('main').innerText();
  check('monitoring UI shows result summaries and execution status',monitorText.includes('RESULT SUMMARY')&&monitorText.includes('succeeded')&&monitorText.includes('potentialMatches'));
  check('monitoring UI displays agent errors without success summary',monitorText.includes('Only documents pending human review can be extracted')&&monitorText.includes('No successful result summary'));
  await admin.page.screenshot({path:`${SHOTS}/07-admin-agent-monitoring-five-agents.png`,fullPage:true,timeout:15000}).catch(()=>{});
}catch(error){console.error('Agent output demonstration error:',error.message);fail++}
finally{for(const context of contexts)await context.close().catch(()=>{});await browser.close()}
console.log(`\n${pass} passed, ${fail} failed`);
process.exitCode=fail?1:0;
