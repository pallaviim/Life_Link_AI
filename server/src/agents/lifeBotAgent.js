
const safe =
  'LifeBot can help with LifeLink and general donation information, but cannot diagnose, determine eligibility, or decide transfusion compatibility. Please ask a qualified healthcare professional for medical decisions.';

export const lifeBotAgent = {
  id: 'lifebot',

  name: 'LifeBot AI Assistant Agent',

  description:
    'Answers platform and general donation questions using safe fallback or configured Groq provider and allowlisted contextual tools.',

  supportedTasks: ['answer-question'],

  inputSchema: {
    message: 'string',
    userId: 'string',
    role: 'string'
  },

  outputSchema: {
    reply: 'string',
    source: 'string'
  },

  tools: [
    'getBloodBankDirectory',
    'getNearbyBloodBanks',
    'getUserRequestStatus',
    'getDonationGuidelines',
    'getDonationCampList',
    'getDonationHistory',
    'answerLifeBot'
  ],

  async execute(input, tools) {
    if (
      typeof input?.message !== 'string' ||
      !input.message.trim()
    ) {
      throw new Error('A message is required');
    }

    const q = input.message.toLowerCase();
    const context = {};

    try {
      if (/nearby|near me/.test(q) && input.location) {
        context.bloodBanks =
          await tools.getNearbyBloodBanks({
            location: input.location,
            radiusKm: 25
          });

      } else if (/blood bank|directory/.test(q)) {
        context.bloodBanks =
          await tools.getBloodBankDirectory({
            city: input.city
          });
      }

      if (/my request|request status|status of/.test(q)) {
        context.request =
          await tools.getUserRequestStatus({
            userId: input.userId,
            requestId: input.requestId
          });
      }

      if (/camp|donation drive/.test(q)) {
        context.camps =
          await tools.getDonationCampList({
            city: input.city
          });
      }

      if (/donation history|my donations|donation record/.test(q)) {
        context.donations = await tools.getDonationHistory({ userId: input.userId });
      }

      if (/guideline|eligible|donation/.test(q)) {
        context.guidelines =
          await tools.getDonationGuidelines();
      }

    } catch {
      // Continue with available context if a tool fails.
    }

    return tools.answerLifeBot({
      ...input,
      authorizedContext: context
    }).catch(() => ({
      reply: safe,
      source: 'fallback'
    }));
  }
};
