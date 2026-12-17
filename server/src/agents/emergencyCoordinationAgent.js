
export const emergencyCoordinationAgent = {
  id: 'emergency-coordination',

  name: 'Emergency Coordination Agent',

  description:
    'Advances the deterministic, persisted notification and escalation workflow for verified requests.',

  supportedTasks: [
    'coordinate-request',
    'advance-escalation',
    'read-request-status',
    'create-blood-request',
    'cancel-blood-request'
  ],

  inputSchema: {
    requestId: 'string'
  },

  outputSchema: {
    requestId: 'string',
    stage: 'number',
    status: 'string'
  },

  tools: [
    'advanceVerifiedRequest',
    'readRequestProgress',
    'getOwnRequestProgress',
    'createBloodRequest',
    'cancelBloodRequest'
  ],

  async execute(input, tools) {
    if(input?.intent==='create'){
      const result=await tools.createBloodRequest(input.draft);
      return {requestId:result.requestId||result.id,status:result.status,stage:0,createdAt:result.createdAt,locationConfigured:Boolean(result.location)};
    }

    if(input?.intent==='cancel'){
      const result=await tools.cancelBloodRequest({requestId:input.requestId,idempotencyKey:input.idempotencyKey});
      return {requestId:result.requestId||result.id,status:result.status,stage:result.escalation?.stage||0};
    }

    if (input?.intent !== 'status' && typeof input?.requestId !== 'string') {
      throw new Error('requestId is required');
    }

    if (input.intent === 'status') {
      const result = await tools.getOwnRequestProgress({ requestId: input.requestId });
      return { requestId: result?.id || input.requestId || '', stage: result?.stage || 0, status: result?.status || 'not_found', verified: Boolean(result?.verified) };
    }

    const result = await tools.advanceVerifiedRequest(input.requestId);

    return {
      requestId: input.requestId,
      ...result
    };
  }
};
