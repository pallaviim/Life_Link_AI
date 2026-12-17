
import {
  RBC_DONORS_BY_RECIPIENT,
  preliminaryCooldownPassed
} from '../services/matching.js';

export const donorMatchingAgent = {
  id: 'donor-matching',

  name: 'Smart Donor Matching Agent',

  description:
    'Ranks potential donor contacts using the reviewed preliminary screen and existing geospatial service.',

  supportedTasks: [
    'match-donors'
  ],

  inputSchema: {
    requestId: 'string',
    bloodGroup: 'ABO/Rh',
    location: '[longitude, latitude]',
    radiusKm: 'number'
  },

  outputSchema: {
    requestId: 'string',
    matches: 'array'
  },

  tools: [
    'findNearbyDonors'
  ],

  async execute(input, tools) {
    if (
      !input?.requestId ||
      !RBC_DONORS_BY_RECIPIENT[input.bloodGroup] ||
      !Array.isArray(input.location) ||
      input.location.length !== 2 ||
      !input.location.every(Number.isFinite)
    ) {
      throw new Error('Invalid donor matching input');
    }

    const donors = await tools.findNearbyDonors(input);
    const now = Date.now();

    const matches = donors
      .filter(d =>
        RBC_DONORS_BY_RECIPIENT[input.bloodGroup].includes(
          d.bloodGroup
        ) &&
        d.available &&
        d.optIn !== false &&
        d.active !== false &&
        preliminaryCooldownPassed(d.lastDonation, now)
      )
      .map(d => {
        const distanceKm = Number(d.distanceKm);

        const score = Number(
          (
            100 -
            Math.min(distanceKm, 100) * 1.1 +
            (d.responseRate
              ? Math.min(10, d.responseRate * 10)
              : 0)
          ).toFixed(1)
        );

        return {
          requestId: input.requestId,
          donorId: String(d.id),
          distanceKm: Number(distanceKm.toFixed(1)),
          bloodGroup: d.bloodGroup,
          availability: true,

          matchExplanation:
            `Preliminary group screen passed; opted in and available; approximately ${distanceKm.toFixed(1)} km away.`,

          matchingScore: score,
          screeningStatus: 'PRELIMINARY_ONLY',
          notificationEligible: true
        };
      })
      .sort((a, b) => b.matchingScore - a.matchingScore);

    return {
      requestId: input.requestId,
      matches,

      reference:
        'ABO/Rh potential contact filter only; clinical testing and crossmatch required.'
    };
  }
};
