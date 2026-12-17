const isObject = value => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const isPoint = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) && Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
const isGroup = value => ['O+','O-','A+','A-','B+','B-','AB+','AB-'].includes(value);

const definitions = {
  findNearbyDonors: { description: 'Search opted-in, available potential donors using the existing geospatial service.', validate: ([x]) => isObject(x) && isPoint(x.location) && isGroup(x.bloodGroup) && Number.isFinite(Number(x.radiusKm ?? 10)) && Number(x.radiusKm ?? 10) >= 1 && Number(x.radiusKm ?? 10) <= 500 },
  advanceVerifiedRequest: { description: 'Advance an already verified emergency request through its persisted workflow.', validate: ([id]) => typeof id === 'string' && id.length > 0 && id.length <= 120 },
  readRequestProgress: { description: 'Read request progress for a trusted backend workflow.', validate: ([id]) => typeof id === 'string' && id.length > 0 && id.length <= 120 },
  getOwnRequestProgress: { description: 'Read only a request visible to the authenticated user.', validate: ([x]) => isObject(x) && (x.requestId === undefined || typeof x.requestId === 'string') },
  createBloodRequest: { description: 'Create a validated blood request for the authenticated user after explicit conversation confirmation.', validate: ([x]) => isObject(x) && typeof x.idempotencyKey==='string' && isGroup(x.bloodGroup) && Number.isInteger(x.units) && x.units>=1 && x.units<=20 && typeof x.hospital==='string' && typeof x.city==='string' },
  cancelBloodRequest: { description: 'Cancel a request after checking authenticated ownership and explicit confirmation.', validate: ([x]) => isObject(x) && typeof x.requestId==='string' && x.requestId.length>0 && x.requestId.length<=120 && typeof x.idempotencyKey==='string' },
  getBloodBankDirectory: { description: 'Read verified blood bank directory entries.', validate: ([x]) => x === undefined || (isObject(x) && (x.city === undefined || typeof x.city === 'string')) },
  getNearbyBloodBanks: { description: 'Search verified nearby blood banks.', validate: ([x]) => isObject(x) && isPoint(x.location) && Number.isFinite(Number(x.radiusKm ?? 25)) && Number(x.radiusKm ?? 25) >= 1 && Number(x.radiusKm ?? 25) <= 500 },
  getUserRequestStatus: { description: 'Read request status scoped to the supplied authenticated user.', validate: ([x]) => isObject(x) && typeof x.userId === 'string' && (x.requestId === undefined || typeof x.requestId === 'string') },
  getDonationGuidelines: { description: 'Return approved general donation guidance.', validate: args => args.length === 0 },
  getDonationCampList: { description: 'Read published donation camps.', validate: ([x]) => x === undefined || (isObject(x) && (x.city === undefined || typeof x.city === 'string')) },
  getDonationHistory: { description: 'Read donation history for the authenticated donor only.', validate: ([x]) => isObject(x) && typeof x.userId === 'string' },
  answerLifeBot: { description: 'Generate a safe LifeBot response from approved context.', validate: ([x]) => isObject(x) && typeof x.message === 'string' && x.message.length <= 1000 },
  loadHistoricalDemand: { description: 'Load recorded verified request history for forecasting.', validate: ([x]) => x === undefined || (isObject(x) && (x.region === undefined || typeof x.region === 'string')) },
  forecastService: { description: 'Call the configured prediction service with validated recorded history.', validate: ([x]) => isObject(x) && Array.isArray(x.history) && Number.isInteger(x.periodDays) && x.periodDays >= 1 && x.periodDays <= 180 },
  savePredictions: { description: 'Persist predictions returned by the configured forecasting service.', validate: ([x]) => Array.isArray(x) && x.length <= 500 },
  readAuthorizedDocument: { description: 'Read an encrypted document after checking owner or reviewer authorization.', validate: ([id]) => typeof id === 'string' && id.length > 0 && id.length <= 120 },
  runOcr: { description: 'Decrypt and OCR an authorized image with local Tesseract.', validate: ([x]) => isObject(x) && typeof x.id === 'string' && typeof x.storageKey === 'string' },
  saveExtraction: { description: 'Save OCR extraction results as pending human review.', validate: ([id, result]) => typeof id === 'string' && isObject(result) && result.verificationStatus === 'PENDING_REVIEW' }
};

const object = (required, properties) => ({ type: 'object', required, properties, additionalProperties: false });
const text = { type: 'string', minLength: 1 };
const point = { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' } };
const parameterSchemas = {
  findNearbyDonors: object(['location','bloodGroup'], { location: point, bloodGroup: { type:'string', enum:['O+','O-','A+','A-','B+','B-','AB+','AB-'] }, radiusKm: { type:'number', minimum:1, maximum:500 } }),
  advanceVerifiedRequest: { type:'array', prefixItems:[text], minItems:1, maxItems:1 },
  readRequestProgress: { type:'array', prefixItems:[text], minItems:1, maxItems:1 },
  getOwnRequestProgress: object([], { requestId:text }),
  createBloodRequest: object(['idempotencyKey','bloodGroup','units','hospital','city'], { idempotencyKey:text, bloodGroup:{type:'string',enum:['O+','O-','A+','A-','B+','B-','AB+','AB-']}, units:{type:'integer',minimum:1,maximum:20}, hospital:{type:'string',minLength:2,maxLength:100}, city:{type:'string',minLength:2,maxLength:60}, urgency:{type:'string',enum:['Critical','High','Normal']} }),
  cancelBloodRequest: object(['requestId','idempotencyKey'], { requestId:text,idempotencyKey:text }),
  getBloodBankDirectory: object([], { city:{type:'string'} }),
  getNearbyBloodBanks: object(['location'], { location:point, radiusKm:{type:'number',minimum:1,maximum:500} }),
  getUserRequestStatus: object(['userId'], { userId:text, requestId:text }),
  getDonationGuidelines: { type:'array', maxItems:0 },
  getDonationCampList: object([], { city:{type:'string'} }),
  getDonationHistory: object(['userId'], { userId:text }),
  answerLifeBot: object(['message'], { message:{type:'string',minLength:1,maxLength:1000} }),
  loadHistoricalDemand: object([], { region:{type:'string',maxLength:60} }),
  forecastService: object(['history','periodDays'], { history:{type:'array',items:{type:'object'}}, periodDays:{type:'integer',minimum:1,maximum:180}, region:{type:'string',maxLength:60} }),
  savePredictions: { type:'array', items:{type:'object'}, maxItems:500 },
  readAuthorizedDocument: { type:'array', prefixItems:[text], minItems:1, maxItems:1 },
  runOcr: object(['id','storageKey'], { id:text, storageKey:text }),
  saveExtraction: { type:'array', prefixItems:[text,object(['verificationStatus'],{verificationStatus:{type:'string',const:'PENDING_REVIEW'},extractedFields:{type:'object'},extractionConfidence:{type:'number',minimum:0,maximum:1},issues:{type:'array',items:{type:'string'}}})], minItems:2, maxItems:2 }
};

export const TOOL_SCHEMAS = Object.freeze(Object.fromEntries(Object.entries(definitions).map(([name, definition]) => [name, { name, description: definition.description, parameters: parameterSchemas[name] }])));

export function validateToolCall(name, args) {
  const definition = definitions[name];
  if (!definition || !Array.isArray(args) || !definition.validate(args)) throw new Error(`Invalid arguments for tool ${name}`);
  return true;
}
