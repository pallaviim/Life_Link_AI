import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {mkdirSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:net';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const runId=`${Date.now()}-${randomBytes(3).toString('hex')}`;
const databaseName=`lifelink_agent_demo_${runId.replace(/-/g,'_')}`;
const testDb=`mongodb://127.0.0.1:27017/${databaseName}`;
const apiPort=4100,webPort=5301,pythonPort=8001;
const api=`http://127.0.0.1:${apiPort}`,web=`http://localhost:${webPort}`;
const shots=path.join(root,'e2e','screenshots',`agent-output-${runId}`);
const privateDir=mkdtempSync(path.join(tmpdir(),'lifelink-agent-demo-'));
const imagePath=path.join(privateDir,'synthetic-request.png');
const requireServer=createRequire(path.join(root,'server','package.json'));
const mongoose=requireServer('mongoose');
const children=[];

function start(cmd,args,cwd,env={}){const child=spawn(cmd,args,{cwd,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});child.logs='';child.stdout.on('data',d=>child.logs+=d);child.stderr.on('data',d=>child.logs+=d);children.push(child);return child}
function stopAll(){for(const child of children)if(child.exitCode===null)child.kill()}
async function stopAndWait(){stopAll();await Promise.all(children.map(child=>child.exitCode!==null?Promise.resolve():new Promise(resolve=>{const timer=setTimeout(resolve,3000);child.once('exit',()=>{clearTimeout(timer);resolve()})})))}
async function waitFor(url,label){for(let i=0;i<80;i++){try{if((await fetch(url)).ok)return}catch{}await new Promise(r=>setTimeout(r,500))}throw new Error(`${label} did not start`)}
async function portFree(port){return new Promise(resolve=>{const server=createServer();server.once('error',()=>resolve(false));server.once('listening',()=>server.close(()=>resolve(true)));server.listen(port,'127.0.0.1')})}
async function dropTestDb(){const connection=await mongoose.createConnection(testDb,{serverSelectionTimeoutMS:3000}).asPromise();await connection.dropDatabase();await connection.close()}
function assert(value,message){if(!value)throw new Error(message)}

let exitCode=1;
try{
  for(const port of [apiPort,webPort,pythonPort])assert(await portFree(port),`Port ${port} is already in use; stop the existing service before this isolated demo.`);
  const envText=requireServer('dotenv').parse((await import('node:fs')).readFileSync(path.join(root,'server','.env')));
  assert(Boolean(envText.GROQ_API_KEY),'A locally configured GROQ_API_KEY is required for the live LifeBot demonstration. The key is not displayed.');
  const {BloodRequest}=await import('../server/src/models.js');
  await mongoose.connect(testDb,{serverSelectionTimeoutMS:4000});
  const now=new Date();
  const history=Array.from({length:7},(_,i)=>{const date=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-7+i,15));return {_id:`agent-demo-history-${i}`,requestId:`agent-demo-history-${i}`,patientId:'patient1',patientName:'Synthetic forecast fixture',bloodGroup:'O+',units:2+i%4,hospital:'Synthetic Demo Hospital',city:'Bengaluru',urgency:'Normal',status:'Fulfilled',verified:true,createdAt:date,timeline:[],matches:[]}});
  await BloodRequest.init();await BloodRequest.insertMany(history);await mongoose.disconnect();

  mkdirSync(shots,{recursive:true});
  const pythonExe=path.join(root,'server','ai_service','.venv','Scripts','python.exe');
  const python=start(pythonExe,['-m','uvicorn','main:app','--host','127.0.0.1','--port',String(pythonPort)],path.join(root,'server','ai_service'));
  await waitFor(`http://127.0.0.1:${pythonPort}/health`,'FastAPI forecast service');
  const server=start(process.execPath,['src/index.js'],path.join(root,'server'),{
    PORT:String(apiPort),MONGODB_URI:testDb,DEMO_MODE:'true',CORS_ORIGINS:web,
    BLOOD_PREDICTION_URL:`http://127.0.0.1:${pythonPort}`,
    DOCUMENT_ENCRYPTION_KEY:randomBytes(32).toString('hex'),
    LIFELINK_PRIVATE_DOCUMENTS_DIR:privateDir,
    ESCALATION_POLL_MS:'1000',ESCALATION_INTERVALS_SECONDS:'2,2,2,2',
    FCM_SERVICE_ACCOUNT_JSON:'',SMTP_HOST:'',SMTP_USER:'',SMTP_PASSWORD:'',TWILIO_ACCOUNT_SID:'',TWILIO_AUTH_TOKEN:''
  });
  await waitFor(`${api}/api/health`,'LifeLink API');
  const client=start(process.execPath,['node_modules/vite/bin/vite.js','--config','vite.e2e.config.js'],path.join(root,'client'));
  await waitFor(web,'Vite client');
  const imageScript=`$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Drawing; $p='${imagePath.replace(/'/g,"''")}'; $b=[System.Drawing.Bitmap]::new(1600,900); $g=[System.Drawing.Graphics]::FromImage($b); $g.Clear([System.Drawing.Color]::White); $f=[System.Drawing.Font]::new('Arial',32,[System.Drawing.FontStyle]::Regular,[System.Drawing.GraphicsUnit]::Pixel); $i=0; @('Hospital: City Care Hospital','Patient Name: Agent Demo Patient','Blood group: A+','Units: 3','Doctor: Dr Rao','2026-12-01','Request ID: LL-2026-TEST') | ForEach-Object { $g.DrawString($_,$f,[System.Drawing.Brushes]::Black,40,(40+$i*100)); $i++ }; $b.Save($p,[System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $b.Dispose()`;
  const image=spawn('powershell.exe',['-NoProfile','-Command',imageScript],{stdio:'ignore'});
  const imageCode=await new Promise(resolve=>image.on('exit',resolve));assert(imageCode===0,'Could not create the synthetic OCR demonstration image.');
  console.log(`Agent output demo stack ready. Screenshots: ${shots}`);
  const test=spawn(process.execPath,[path.join(root,'e2e','agent-output-demo.spec.mjs'),shots,imagePath,web],{stdio:'inherit'});
  exitCode=await new Promise(resolve=>test.on('exit',resolve));
  if(exitCode!==0)console.error('API log tail:',server.logs.split('\n').slice(-12).join('\n'));
}catch(error){console.error(`Agent output demo failed: ${error.message}`);exitCode=1}
finally{
  await stopAndWait();
  try{await dropTestDb()}catch{}
  const safeTemp=path.resolve(privateDir).startsWith(path.resolve(tmpdir())+path.sep);
  if(safeTemp)rmSync(privateDir,{recursive:true,force:true});
}
process.exit(exitCode);
