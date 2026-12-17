const GROUPS = new Set(['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-']);
const supported = new Set([
  'donor-matching:match-donors',
  'emergency-coordination:read-request-status',
  'emergency-coordination:cancel-blood-request',
  'blood-prediction:predict-demand',
  'lifebot:answer-question',
  'document-verification:extract-document'
]);

export function validateIntent(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const agentId = String(value.agentId || '');
  const task = String(value.task || '');
  if (!supported.has(`${agentId}:${task}`)) return null;
  const params = value.params && typeof value.params === 'object' && !Array.isArray(value.params) ? value.params : {};
  const result = { agentId, task, params: {} };
  if (agentId === 'donor-matching') {
    const group = String(params.bloodGroup || '').toUpperCase();
    const radiusKm = Number(params.radiusKm || 10);
    if (!GROUPS.has(group) || !Number.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 500) return null;
    result.params = { bloodGroup: group, radiusKm };
  } else if (agentId === 'emergency-coordination') {
    if (params.requestId && typeof params.requestId !== 'string') return null;
    result.params = { ...(params.requestId ? { requestId: params.requestId.slice(0, 120) } : {}) };
  } else if (agentId === 'blood-prediction') {
    const periodDays = Number(params.periodDays || 30);
    if (!Number.isInteger(periodDays) || periodDays < 1 || periodDays > 180) return null;
    if (params.region !== undefined && (typeof params.region !== 'string' || params.region.length > 60)) return null;
    result.params = { periodDays, ...(params.region ? { region: params.region.trim() } : {}) };
  } else if (agentId === 'document-verification') {
    if (typeof params.documentId !== 'string' || !params.documentId.trim()) return null;
    result.params = { documentId: params.documentId.trim().slice(0, 120) };
  }
  return result;
}

export function deterministicIntent(message) {
  const text = String(message || '').trim();
  const q = text.toLowerCase();
  const group = text.match(/\b(AB|A|B|O)[\s-]*([+-])(?![A-Z0-9])/i)?.[0]?.replace(/[\s-]/g, '').toUpperCase();
  const radius = q.match(/\b(\d{1,3})\s*(?:km|kilomet(?:er|re)s?)\b/);
  const requestId = text.match(/\bLL-\d{4}-\d+\b/i)?.[0] || text.match(/\b(?:request|req)(?:\s+(?:id|number))?\s*[:#-]\s*([a-z0-9-]{4,})/i)?.[1];
  if (/\b(donor|donors|find|match).*(?:near|nearby|within)|\b(?:near|nearby|within).*(?:donor|blood)/i.test(q) && group) {
    return validateIntent({ agentId: 'donor-matching', task: 'match-donors', params: { bloodGroup: group, radiusKm: radius ? Number(radius[1]) : 10 } });
  }
  if (/\b(?:request|emergency).*(?:status|track)|\b(?:status|track).*(?:request|emergency)/i.test(q)) {
    return validateIntent({ agentId: 'emergency-coordination', task: 'read-request-status', params: { requestId } });
  }
  if (/\b(?:cancel|withdraw)\b.*\b(?:my\s+)?(?:blood\s+)?request\b/i.test(q)) {
    return validateIntent({ agentId:'emergency-coordination', task:'cancel-blood-request', params:{ requestId } });
  }
  if (/\b(?:predict|forecast).*(?:demand|blood)|\b(?:blood demand|shortage forecast)/i.test(q)) {
    const days = q.match(/\b(\d{1,3})\s*days?\b/);
    const knownRegions = ['Bengaluru','Bangalore','Mysuru','Mysore','Mangaluru','Mangalore','Hubballi','Shivamogga'];
    const region = knownRegions.find(name => new RegExp(`\\b${name}\\b`, 'i').test(text));
    return validateIntent({ agentId: 'blood-prediction', task: 'predict-demand', params: { periodDays: days ? Number(days[1]) : 30, ...(region ? { region } : {}) } });
  }
  if (/\b(?:check|review|process|read|verify).*(?:document|upload|image)|\bdocument\s+(?:doc[-\w]+|[a-f0-9]{12,})/i.test(q)) {
    const documentId = text.match(/\b(?:doc-[\w-]+|[a-f0-9]{24})\b/i)?.[0];
    if (documentId) return validateIntent({ agentId: 'document-verification', task: 'extract-document', params: { documentId } });
  }
  if (/(?:blood bank|bloodbank|\bdonor\b|\bblood\b|bank|donation history|donation record|guideline|eligib|camp|donation)/i.test(q)) {
    return { agentId: 'lifebot', task: 'answer-question', params: {} };
  }
  return null;
}

const BLOOD_GROUP_RE = /\b(AB|A|B|O)[\s-]*([+-])(?![A-Z0-9])/i;
const KNOWN_CITIES = ['Bengaluru','Bangalore','Mysuru','Mysore','Mangaluru','Mangalore','Hubballi','Shivamogga'];
export function isCreateRequestIntent(message) {
  const q=String(message||'').toLowerCase();
  if(/\b(?:create|make|submit|raise)\b.{0,30}\b(?:blood|emergency)\s+request\b|\brequest\s+(?:some\s+)?blood\b/.test(q))return true;
  if(/\b(?:near|nearby|within|donors?)\b/.test(q))return false;
  return /\bi\s+need\s+(?:some\s+)?(?:(?:AB|A|B|O)[+-]\s+)?blood\s+(?:urgently|urgent)\b/i.test(q);
}

export function extractRequestFields(message, current={}) {
  const text=String(message||'').trim();
  const fields={};
  const group=text.match(BLOOD_GROUP_RE)?.[0]?.replace(/[\s-]/g,'').toUpperCase();
  if(GROUPS.has(group))fields.bloodGroup=group;
  const city=KNOWN_CITIES.find(name=>new RegExp(`\\b${name}\\b`,'i').test(text));
  if(city)fields.city=city;
  const units=text.match(/\b(\d{1,2})\s*(?:units?|bags?)\b/i)||(!current.units&&/^\d{1,2}$/.test(text)?[text,text]:null);
  if(units&&Number(units[1])>=1&&Number(units[1])<=20)fields.units=Number(units[1]);
  if(/\bcritical\b/i.test(text))fields.urgency='Critical';
  else if(/\bhigh|urgent(?:ly)?\b/i.test(text))fields.urgency='High';
  const facility=text.match(/\b(?:at|hospital(?:\s+is)?|clinic(?:\s+is)?)\s+([A-Za-z][A-Za-z0-9 .,'’&-]{1,78}(?:hospital|clinic|medical\s+centre|medical\s+center))\b/i);
  if(facility)fields.hospital=facility[1].trim();
  if(current.awaiting==='hospital'&&!fields.hospital&&text.length>=2&&text.length<=100&&!/^(yes|no|confirm|cancel)$/i.test(text))fields.hospital=text.replace(/^(?:the\s+)?/i,'').trim();
  if(current.awaiting==='city'&&!fields.city&&text.length>=2&&text.length<=60&&/^[\p{L}][\p{L} .'-]*$/u.test(text))fields.city=text;
  return fields;
}

export function isConfirmation(message){return /^(?:yes|yeah|yep|confirm|submit|go ahead|create it)(?:\s+(?:please|now|submit|create))?[.! ]*$/i.test(String(message||'').trim())}
export function isRejection(message){return /^(?:no|nope|cancel|stop|never mind|nevermind)(?:\s+(?:please|it|the request))?[.! ]*$/i.test(String(message||'').trim())}

export function buildIntentPrompt(message) {
  return `Classify this authenticated LifeLink user's request. Return only JSON with {"agentId":"...","task":"...","params":{...}}. Allowed pairs: donor-matching/match-donors (requires bloodGroup among O+,O-,A+,A-,B+,B-,AB+,AB- and optional radiusKm), emergency-coordination/read-request-status (optional requestId), emergency-coordination/cancel-blood-request (optional requestId; cancellation still requires a separate user confirmation), blood-prediction/predict-demand (optional periodDays and region), document-verification/extract-document (requires documentId only if explicitly provided), lifebot/answer-question (general LifeLink information and discovery questions). Never invent IDs, locations, blood groups, or claim an action has occurred. If unclear, use lifebot/answer-question with empty params. User request: ${JSON.stringify(String(message).slice(0, 1000))}`;
}
