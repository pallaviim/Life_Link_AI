const list=(key,fallback)=>{const values=String(process.env[key]||fallback).split(',').map(Number).filter(x=>Number.isFinite(x)&&x>0);return values.length?values:fallback.split(',').map(Number)};
export const ESCALATION_RADII_KM=list('ESCALATION_RADII_KM','5,10,25,50').slice(0,4);
while(ESCALATION_RADII_KM.length<4)ESCALATION_RADII_KM.push(ESCALATION_RADII_KM.at(-1)||5);
export const ESCALATION_INTERVALS_SECONDS=list('ESCALATION_INTERVALS_SECONDS','300,300,600,900').slice(0,4);
while(ESCALATION_INTERVALS_SECONDS.length<4)ESCALATION_INTERVALS_SECONDS.push(ESCALATION_INTERVALS_SECONDS.at(-1)||300);
export const ESCALATION_POLL_MS=Math.max(1000,Number(process.env.ESCALATION_POLL_MS)||5000);
export const ESCALATION_LOCK_MS=Math.max(10000,Number(process.env.ESCALATION_LOCK_MS)||60000);
export const ESCALATION_ACCEPTANCE_TARGET=Math.max(1,Number(process.env.ESCALATION_ACCEPTANCE_TARGET)||1);
export const RETRY_BACKOFF_SECONDS=list('ESCALATION_RETRY_SECONDS','10,30,90');
export function nextStageDue(stage,now=Date.now()){const wait=ESCALATION_INTERVALS_SECONDS[Math.min(Math.max(stage-1,0),3)]||300;return new Date(now+wait*1000)}
export function retryDue(attempt,now=Date.now()){const wait=RETRY_BACKOFF_SECONDS[Math.min(Math.max(attempt-1,0),RETRY_BACKOFF_SECONDS.length-1)]||60;return new Date(now+wait*1000)}
