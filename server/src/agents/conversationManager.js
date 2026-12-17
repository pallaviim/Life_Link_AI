import { randomBytes } from 'node:crypto';
import { extractRequestFields, isConfirmation, isRejection } from './intentRouter.js';

const ttlMs=15*60*1000;
const questions={bloodGroup:'Which blood group do you need?',city:'Which city should the request be for?',units:'How many units are needed (1 to 20)?',hospital:'Which hospital should handle the request?'};
const clean=value=>String(value||'').replace(/[\r\n\t]/g,' ').trim().slice(0,100);

export function createConversationManager({now=()=>Date.now(),makeId=()=>randomBytes(18).toString('hex'),repository}={}){
  const sessions=new Map();
  const read=async userId=>{const row=repository?await repository.read(userId):sessions.get(userId);if(row&&row.expiresAt>now())return row;if(row){if(repository)await repository.remove(userId);else sessions.delete(userId)}return null};
  const update=async(userId,fn)=>{if(repository)return repository.update(userId,now(),fn);const row=await read(userId),out=fn(row);if(out.session)sessions.set(userId,out.session);else sessions.delete(userId);return out.result};
  function firstMissing(draft){return ['bloodGroup','city','units','hospital'].find(key=>!draft[key])};
  function summary(draft){return `Please confirm this blood request: ${draft.bloodGroup}, ${draft.units} unit(s), ${draft.hospital}, ${draft.city}, urgency ${draft.urgency||'Normal'}. Reply “yes” to submit or “no” to discard.`}
  async function beginRequest(userId,message,defaults={}){
    const draft={bloodGroup:defaults.bloodGroup,city:defaults.city,units:defaults.units,hospital:defaults.hospital,urgency:/\bcritical\b/i.test(message)?'Critical':/\bhigh|urgent(?:ly)?\b/i.test(message)?'High':'Normal'};
    Object.assign(draft,extractRequestFields(message));
    const session={id:makeId(),kind:'create',state:'collecting',draft,expiresAt:now()+ttlMs};
    const missing=firstMissing(draft);
    if(missing){session.awaiting=missing;await repository?.write(userId,session);if(!repository)sessions.set(userId,session);return {kind:'reply',reply:questions[missing],awaiting:missing}}
    session.state='confirm';
    await repository?.write(userId,session);if(!repository)sessions.set(userId,session);
    return {kind:'reply',reply:summary(draft),awaitingConfirmation:true,actionId:session.id};
  }
  async function advance(userId,message){
    return update(userId,session=>{
      if(!session)return {session:null,result:null};
      if(session.state==='completed'){if(isConfirmation(message))return {session,result:{kind:'repeat-result',result:session.result}};return {session:null,result:null}}
      if(session.state==='processing')return {session,result:{kind:'reply',reply:'I’m still processing that confirmed action. Please wait a moment before sending another confirmation.'}};
      if(session.state==='confirm'){
        if(isRejection(message))return {session:null,result:{kind:'reply',reply:'Okay, I discarded the pending action. No request was changed.'}};
        if(isConfirmation(message)){session.state='processing';session.expiresAt=now()+ttlMs;return {session,result:{kind:'confirm',id:session.id,action:session.kind,draft:session.draft}}}
        return {session,result:{kind:'reply',reply:'Please reply “yes” to confirm or “no” to discard this action.'}};
      }
      if(/^(?:cancel|stop|discard|never mind|nevermind)\b/i.test(String(message||'').trim()))return {session:null,result:{kind:'reply',reply:'I discarded the request draft. Nothing was submitted.'}};
      const missing=firstMissing(session.draft);Object.assign(session.draft,extractRequestFields(message,{awaiting:missing,units:session.draft.units}));
      const next=firstMissing(session.draft);session.expiresAt=now()+ttlMs;session.awaiting=next||null;
      if(next)return {session,result:{kind:'reply',reply:questions[next],awaiting:next}};
      session.state='confirm';return {session,result:{kind:'reply',reply:summary(session.draft),awaitingConfirmation:true,actionId:session.id}};
    });
  }
  async function beginCancel(userId,request){
    const session={id:makeId(),kind:'cancel',state:'confirm',draft:{requestId:request.id,status:request.status},expiresAt:now()+ttlMs};
    if(repository)await repository.write(userId,session);else sessions.set(userId,session);
    return {kind:'reply',reply:`Please confirm cancelling request ${request.id} (currently ${request.status}). Reply “yes” to cancel or “no” to keep it.`,awaitingConfirmation:true,actionId:session.id};
  }
  async function complete(userId,id,result){const outcome=await update(userId,session=>{if(!session||session.id!==id||session.state!=='processing')return {session,result:false};session.state='completed';session.result=result;session.expiresAt=now()+ttlMs;return {session,result:true}});if(!outcome)throw new Error('Confirmation is expired or already used')}
  async function fail(userId,id){return update(userId,session=>{if(session?.id===id&&session.state==='processing'){session.state='confirm';session.expiresAt=now()+ttlMs}return {session,result:null}})}
  async function clear(userId){if(repository)return repository.remove(userId);sessions.delete(userId)}
  return {current:read,beginRequest,advance,beginCancel,complete,fail,clear};
}
