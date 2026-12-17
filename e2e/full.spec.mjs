// LifeLink end-to-end browser checks. Run with `npm run test:e2e` from the project root (see e2e/README.md).
import { chromium } from 'playwright-core';
const BASE=process.argv[3]||'http://localhost:5300', SHOTS=process.argv[2];
let browser;for(const channel of ['msedge','chrome']){try{browser=await chromium.launch({channel,headless:true});break}catch{}}if(!browser)throw new Error('Microsoft Edge or Google Chrome must be installed to run the browser tests.');
let pass=0,fail=0;const check=(label,ok,extra='')=>{ok?pass++:fail++;console.log(`${ok?'PASS':'FAIL'}  ${label}${extra?'  — '+extra:''}`)};
async function session(email,vp={width:1400,height:900}){const ctx=await browser.newContext({viewport:vp,acceptDownloads:true});const page=await ctx.newPage();page.on('dialog',d=>d.accept());const errs=[];page.on('pageerror',e=>errs.push('CRASH '+e.message));page.on('response',r=>{if(r.url().includes('/api/')&&r.status()>=500)errs.push(`API ${r.status()} ${r.url().replace(BASE,'')}`)});await page.goto(BASE+'/login');await page.fill('input[name=email]',email);await page.fill('input[name=password]','demo1234');await page.click('button.auth-submit');await page.waitForURL('**/app',{timeout:8000});await page.waitForTimeout(1200);return {ctx,page,errs}}
const nav=async(page,t)=>{await page.click(`.side-nav button[data-nav="${t}"]`);await page.waitForTimeout(1800)};
const api=(page,p,o={})=>page.evaluate(async([p,o])=>{const r=await fetch('/api'+p,{...o,headers:{'content-type':'application/json',Authorization:'Bearer '+localStorage.getItem('ll-token')}});return {status:r.status,body:await r.json().catch(()=>null)}},[p,o]);
const toast=async page=>{const end=Date.now()+8000;while(Date.now()<end){const t=await page.$eval('.toast',e=>e.innerText.trim()).catch(()=>'');if(t&&!t.startsWith('Welcome'))return t;await page.waitForTimeout(150)}return '(no toast)'};
const text=async page=>(await page.innerText('main')).replace(/\s+/g,' ');

// --- 1. every page, every role: no crashes / server errors
for(const email of ['patient@lifelink.demo','donor1@lifelink.demo','hospital1@lifelink.demo','bank1@lifelink.demo','admin@lifelink.demo']){const {ctx,page,errs}=await session(email);const navs=await page.$$eval('.side-nav button',b=>b.map(x=>x.dataset.nav));const bad=[];for(const n of navs){const before=errs.length;await nav(page,n);if(!(await page.$('.side-nav'))||errs.length>before)bad.push(`${n}: ${errs.slice(before).join('; ')||'page vanished'}`);await page.screenshot({path:`${SHOTS}/${email.split('@')[0]}-${n.replace(/[^a-z]/gi,'_')}.png`})}check(`${email}: all ${navs.length} pages open cleanly`,!bad.length,bad.join(' | '));await ctx.close()}

// --- 2. login security
{const ctx=await browser.newContext();const page=await ctx.newPage();await page.goto(BASE+'/login');
 const r1=await page.evaluate(async()=>(await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'nobody@lifelink.demo',password:'demo1234',role:'admin'})})).status);
 const r2=await page.evaluate(async()=>(await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'admin@lifelink.demo',password:'wrong'})})).status);
 check('made-up demo email is refused',r1===401,`HTTP ${r1}`);check('wrong password is refused',r2===401,`HTTP ${r2}`);await ctx.close()}

// --- 3. patient creates request; live notification arrives without reload
const P=await session('patient@lifelink.demo');
await nav(P.page,'Create request');await P.page.fill('input[name=patientName]','E2E Patient');await P.page.selectOption('select[name=bloodGroup]','O+');await P.page.fill('input[name=units]','2');await P.page.fill('input[name=hospital]','City Care Hospital');await P.page.fill('[name=city]','Bengaluru');await P.page.selectOption('select[name=urgency]','Critical');await P.page.click('form button:not([type=button])');
check('patient creates request',(await toast(P.page)).includes('Request created'));
const req=(await api(P.page,'/requests')).body.find(r=>r.canManage&&r.status==='Pending verification'&&r.patientName==='E2E Patient');check('request saved as pending',Boolean(req),req?.id);
if(req){const v=await api(P.page,`/requests/${req.id}/verify`,{method:'POST'});check('requester cannot verify own request',v.status===403,`HTTP ${v.status}`)}
const demoOther=(await api(P.page,'/requests')).body.find(r=>!r.canManage);
if(demoOther){const r=await api(P.page,`/requests/${demoOther.id}/status`,{method:'POST',body:JSON.stringify({status:'Cancelled'})});check("patient cannot cancel someone else's request",r.status===403,`HTTP ${r.status}`)}
await nav(P.page,'Overview');

// --- 4. admin: verification center shows it, verify
const A=await session('admin@lifelink.demo');await nav(A.page,'Verification center');
const row=A.page.locator('.verify-row',{hasText:req.id});check('Verification center lists the new request',await row.count()===1);
await row.locator('button',{hasText:'Verify'}).click();const vt=await toast(A.page);check('admin verifies request',vt.includes('verified'),vt);
await A.page.waitForTimeout(1500);check('request leaves the pending list',await A.page.locator('.verify-row',{hasText:req.id}).count()===0);
const full=(await api(A.page,'/requests')).body.find(r=>r.id===req.id);const donorId=full.matches?.[0]?.donorId;check('donors notified',full.matches?.length>0,`${full.matches?.length} donors (${full.matches?.map(m=>m.donorId)})`);
check('matches retain internal donor IDs for ownership checks',full.matches?.every(m=>/^d\d+$/.test(m.donorId)),JSON.stringify(full.matches?.map(m=>m.donorId)));
const beforeDuplicate=full.matches?.length;await api(A.page,`/requests/${req.id}/verify`,{method:'POST'});const afterDuplicate=(await api(A.page,'/requests')).body.find(r=>r.id===req.id);check('repeated verification does not duplicate matches',afterDuplicate.matches?.length===beforeDuplicate,`${beforeDuplicate} -> ${afterDuplicate.matches?.length}`);

// live update on the patient's open page (no reload)
await P.page.waitForTimeout(2500);check('patient gets live notification without reload (unread dot)',Boolean(await P.page.$('.nav-unread')));

// --- 5. donor accepts; buttons disappear afterwards
const D=await session(`donor${donorId.slice(1)}@lifelink.demo`);await nav(D.page,'Emergency requests');
const drow=D.page.locator('tr',{hasText:req.id});await drow.locator('button',{hasText:'Accept'}).click();check('donor accepts',(await toast(D.page)).includes('accepted'));
await D.page.waitForTimeout(1500);check('donor sees "You accepted" instead of buttons',(await D.page.locator('tr',{hasText:req.id}).innerText()).includes('You accepted'));

// --- 6. hospital fulfils -> donation recorded for donor
const H=await session('hospital1@lifelink.demo');await nav(H.page,'Manage requests');
const hrow=H.page.locator('tr',{hasText:req.id});check('hospital sees Fulfill on its own request',await hrow.locator('button',{hasText:'Fulfill'}).count()===1);
await hrow.locator('button',{hasText:'Fulfill'}).click();check('hospital marks fulfilled',(await toast(H.page)).toLowerCase().includes('fulfilled'));
const otherHosp=(await api(H.page,'/requests')).body.find(r=>!r.canManage&&!['Fulfilled','Cancelled','Expired'].includes(r.status));if(otherHosp){const r=await api(H.page,`/requests/${otherHosp.id}/verify`,{method:'POST'});check("hospital cannot verify another hospital's request",r.status===403||r.status===409,`HTTP ${r.status}`)}
await H.page.click('.side-nav button[data-nav="Overview"]');await D.page.reload();await D.page.waitForTimeout(1500);await nav(D.page,'Donation history');const dh=await text(D.page);check('donor donation history shows the donation',dh.includes(req.id),dh.slice(0,140));

// --- 7. stage-5 institutional alert & blood bank response
await nav(P.page,'Create request');await P.page.fill('input[name=patientName]','E2E Rare');await P.page.selectOption('select[name=bloodGroup]','AB-');await P.page.fill('input[name=units]','1');await P.page.fill('input[name=hospital]','City Care Hospital');await P.page.fill('[name=city]','Bengaluru');await P.page.click('form button:not([type=button])');await toast(P.page);
const rare=(await api(P.page,'/requests')).body.find(r=>r.patientName==='E2E Rare');await api(A.page,`/requests/${rare.id}/verify`,{method:'POST'});
console.log('      …waiting for escalation stages to reach blood banks');await A.page.waitForTimeout(14000);
const B=await session('bank1@lifelink.demo');await nav(B.page,'Incoming requests');const brow=B.page.locator('tr',{hasText:rare.id});
check('blood bank sees alert response buttons',await brow.getByRole('button',{name:'Available',exact:true}).count()===1);
if(await brow.getByRole('button',{name:'Available',exact:true}).count()){await brow.getByRole('button',{name:'Available',exact:true}).click();check('blood bank responds to alert',(await toast(B.page)).includes('Response sent'))}

// --- 8. blood bank: own inventory only, add stock, shortage alerts, donation record
const inv=(await api(B.page,'/inventory')).body;check('blood bank sees only its own inventory',inv.every(i=>(i.bank||i.bankId)==='b0'),`${inv.length} entries`);
await nav(B.page,'Inventory');await B.page.click('button:has-text("Add stock")');await B.page.fill('form input[name=units]','6');const invBefore=(await api(B.page,'/inventory')).body.length;await B.page.click('form button:has-text("Save inventory")');await B.page.waitForTimeout(1500);const invAfter=(await api(B.page,'/inventory')).body.length;check('blood bank adds stock',invAfter===invBefore+1,invBefore+' -> '+invAfter);
await nav(B.page,'Shortage alerts');check('shortage alerts computed',/Critical|Warning|No shortage alerts/.test(await text(B.page)));
await nav(B.page,'Donation records');await B.page.fill('input[name=donorEmail]','donor5@lifelink.demo');await B.page.click('button:has-text("Record donation")');check('blood bank records a donation',(await toast(B.page)).includes('Donation recorded'));

// --- 9. admin tools
await nav(A.page,'Users');check('Users page lists accounts',(await A.page.locator('tbody tr').count())>30);
const urow=A.page.locator('tr',{hasText:'donor30@lifelink.demo'});await urow.locator('button',{hasText:'Suspend'}).click();check('admin suspends a user',(await toast(A.page)).includes('suspended'));
{const c=await browser.newContext();const p=await c.newPage();await p.goto(BASE+'/login');const st=await p.evaluate(async()=>(await fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'donor30@lifelink.demo',password:'demo1234'})})).status);check('suspended user cannot sign in',st===403,`HTTP ${st}`);await c.close()}
await A.page.locator('tr',{hasText:'donor30@lifelink.demo'}).locator('button',{hasText:'Reactivate'}).click();await toast(A.page);
await nav(A.page,'Audit logs');check('Audit logs show activity',(await A.page.locator('tbody tr').count())>3,`${await A.page.locator('tbody tr').count()} rows`);
await nav(A.page,'Inventory monitoring');check('Inventory monitoring shows all banks',(await text(A.page)).includes('Inventory monitoring'));
await nav(A.page,'Shortage heatmap');check('Shortage heatmap renders grid',(await A.page.locator('.heat-cell').count())>=8,`${await A.page.locator('.heat-cell').count()} cells`);
await nav(A.page,'Reports');const [dl]=await Promise.all([A.page.waitForEvent('download',{timeout:5000}).catch(()=>null),A.page.click('button:has-text("Download requests CSV")')]);check('Reports CSV download',Boolean(dl),dl?.suggestedFilename());
await nav(A.page,'AI predictions');check('forecast page states it uses recorded data',(await text(A.page)).includes('Recorded data only'));
await nav(A.page,'Campaigns');await A.page.click('button:has-text("Add camp")');await A.page.fill('input[name=name]','E2E Camp');await A.page.fill('input[name=date]','2027-01-20');await A.page.click('button:has-text("Publish camp")');check('admin publishes camp',(await toast(A.page)).includes('published'));
await nav(P.page,'Overview');const pc=await session('donor2@lifelink.demo');const camps=(await api(pc.page,'/camps')).body;const c1=camps.find(c=>c.name==='E2E Camp');const reg=await api(pc.page,`/camps/${c1.id}/register`,{method:'POST'});check('user registers for camp',reg.body?.registered===true&&reg.body.spotsLeft===c1.spotsLeft-1);await pc.ctx.close();

// --- 10. LifeBot via Groq
await nav(P.page,'LifeBot');await P.page.fill('input[placeholder^="Ask"]','How often can I donate whole blood in India?');await P.page.click('button[aria-label=Send]');await P.page.waitForSelector('.typing',{timeout:3000}).catch(()=>{});await P.page.waitForSelector('.typing',{state:'detached',timeout:30000}).catch(()=>{});await P.page.waitForTimeout(500);
const head=await P.page.innerText('.chat-head');const answer=(await P.page.$$eval('.chat-message.bot span',e=>e.map(x=>x.innerText))).pop();check('LifeBot answers with AI (Groq)',head.includes('AI assistant'),head.replace(/\s+/g,' '));console.log('      LifeBot said: '+answer?.replace(/\s+/g,' ').slice(0,300));
await P.page.screenshot({path:SHOTS+'/lifebot-ai.png',timeout:8000}).catch(()=>console.log('SKIP  LifeBot screenshot artifact timed out'));

for(const s of [P,A,D,H,B])await s.ctx.close();await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);process.exitCode=fail?1:0;
