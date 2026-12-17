import {donorMatchingAgent} from './donorMatchingAgent.js';
import {emergencyCoordinationAgent} from './emergencyCoordinationAgent.js';
import {bloodPredictionAgent} from './bloodPredictionAgent.js';
import {lifeBotAgent} from './lifeBotAgent.js';
import {documentVerificationAgent} from './documentVerificationAgent.js';
import {TOOL_SCHEMAS,validateToolCall} from './toolRegistry.js';

export const AGENTS=[donorMatchingAgent,emergencyCoordinationAgent,bloodPredictionAgent,lifeBotAgent,documentVerificationAgent];
const retryLimits={'donor-matching':1,'lifebot':1,'emergency-coordination':0,'blood-prediction':0,'document-verification':0};

export function createOrchestrator({tools={},record=async()=>{},timeoutMs=25000}={}){
  const registry=new Map(AGENTS.map(a=>[a.id,a]));
  return {
    registry:()=>AGENTS.map(({id,name,description,supportedTasks,inputSchema,outputSchema,tools})=>({id,name,description,supportedTasks,inputSchema,outputSchema,tools:tools.map(tool=>TOOL_SCHEMAS[tool]).filter(Boolean),retryLimit:retryLimits[id]||0})),
    async execute(agentId,task,input,context={}){
      const agent=registry.get(agentId);
      if(!agent||!agent.supportedTasks.includes(task))throw new Error('Unsupported agent task');
      const runId=`${agentId}-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,startedAt=new Date();
      try{validateInput(agentId,task,input)}catch(error){await record({id:runId,agentId,agentName:agent.name,taskType:task,inputReference:executionReference(agentId,input),outputSummary:'',status:'failed',startedAt,completedAt:new Date(),durationMs:Date.now()-startedAt.getTime(),errorDetails:String(error.message).slice(0,240)});throw error}
      const timer=new AbortController();
      const allowed=Object.fromEntries(agent.tools.filter(name=>typeof tools[name]==='function'&&TOOL_SCHEMAS[name]).map(name=>[name,(...args)=>{validateToolCall(name,args);return tools[name](...args,{...context,signal:timer.signal,executionId:runId})}]));
      await record({id:runId,agentId,agentName:agent.name,taskType:task,inputReference:executionReference(agentId,input),outputSummary:'',status:'running',startedAt});
      const attempts=retryLimits[agentId]||0;let timeout;
      for(let attempt=0;;attempt++){
        try{
          const output=await Promise.race([agent.execute(input,allowed),new Promise((_,reject)=>{timeout=setTimeout(()=>{timer.abort();reject(Object.assign(new Error('Agent execution timed out'),{code:'TIMEOUT'}))},timeoutMs)})]);
          if(!output||typeof output!=='object'||Array.isArray(output))throw new Error('Invalid agent output');
          validateOutput(agent,output);
          await record({id:runId,agentId,agentName:agent.name,taskType:task,inputReference:executionReference(agentId,input),outputSummary:summarize(output),status:'succeeded',startedAt,completedAt:new Date(),durationMs:Date.now()-startedAt.getTime()});
          return output;
        }catch(error){
          if(attempt<attempts&&error.code!=='TIMEOUT')continue;
          await record({id:runId,agentId,agentName:agent.name,taskType:task,inputReference:executionReference(agentId,input),outputSummary:'',status:error.code==='TIMEOUT'?'timed_out':'failed',startedAt,completedAt:new Date(),durationMs:Date.now()-startedAt.getTime(),errorDetails:String(error.message).slice(0,240)});
          throw error;
        }finally{clearTimeout(timeout)}
      }
    }
  }
}
function validateInput(agentId,task,input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw new Error('Agent input must be an object');
  if(agentId==='donor-matching'&&(typeof input.requestId!=='string'||!['O+','O-','A+','A-','B+','B-','AB+','AB-'].includes(input.bloodGroup)||!Array.isArray(input.location)||input.location.length!==2||!input.location.every(Number.isFinite)||!Number.isFinite(Number(input.radiusKm??10))||Number(input.radiusKm??10)<=0))throw new Error('Invalid donor matching input');
  if(agentId==='emergency-coordination'&&(!['coordinate-request','advance-escalation','read-request-status','create-blood-request','cancel-blood-request'].includes(task)||(task==='read-request-status'?input.requestId!==undefined&&typeof input.requestId!=='string':task==='create-blood-request'?input.intent!=='create'||!input.draft||typeof input.draft!=='object'||typeof input.draft.idempotencyKey!=='string':task==='cancel-blood-request'?input.intent!=='cancel'||typeof input.requestId!=='string'||!input.requestId.trim()||typeof input.idempotencyKey!=='string':typeof input.requestId!=='string'||!input.requestId.trim())))throw new Error('Invalid emergency coordination input');
  if(agentId==='lifebot'&&(typeof input.message!=='string'||!input.message.trim()))throw new Error('Invalid LifeBot input');
  if(agentId==='document-verification'&&task==='extract-document'&&(typeof input.documentId!=='string'||!input.documentId.trim()))throw new Error('Invalid document verification input');
  if(agentId==='blood-prediction'&&input.periodDays!==undefined&&(!Number.isInteger(input.periodDays)||input.periodDays<1||input.periodDays>180))throw new Error('Invalid prediction period');
}
function validateOutput(agent,out){const required=agent.id==='donor-matching'?['requestId','matches']:agent.id==='emergency-coordination'?['requestId','stage','status']:agent.id==='blood-prediction'?['status','predictions']:agent.id==='lifebot'?['reply','source']:['verificationStatus','extractedFields','issues'];for(const key of required)if(!(key in out))throw new Error(`Invalid ${agent.id} output: missing ${key}`);if((agent.id==='donor-matching'&&!Array.isArray(out.matches))||(agent.id==='blood-prediction'&&!Array.isArray(out.predictions))||(agent.id==='document-verification'&&!Array.isArray(out.issues)))throw new Error(`Invalid ${agent.id} output structure`)}
function executionReference(agentId,input){if(agentId==='lifebot')return '';return String(input?.requestId||input?.documentId||'').slice(0,120)}
function summarize(out){const summary={};for(const key of ['status','stage','verified','source','model','verificationStatus'])if(out[key]!==undefined)summary[key]=out[key];if(Array.isArray(out.matches)){summary.potentialMatches=out.matches.length;const distances=out.matches.map(x=>Number(x.distanceKm)).filter(Number.isFinite);if(distances.length)summary.nearestApproxKm=Math.min(...distances)}if(Array.isArray(out.predictions))summary.forecastRows=out.predictions.length;if(Array.isArray(out.issues)){summary.issueCount=out.issues.length;summary.extractedFieldCount=Object.keys(out.extractedFields||{}).length;if(Number.isFinite(out.extractionConfidence))summary.extractionConfidence=out.extractionConfidence}if(typeof out.reply==='string')summary.replyLength=out.reply.length;return JSON.stringify(summary).slice(0,300)}
