import {RBC_DONORS_BY_RECIPIENT, preliminaryCooldownPassed} from './matching.js';

const closedStatuses = new Set(['Fulfilled', 'Cancelled', 'Expired']);

export async function rematchDonorForOpenRequests({donor, requests, radiiKm, execute, claimMatch, notify, now = new Date()}) {
  const summary = {evaluated: 0, matched: 0, failures: []};
  const donorId = String(donor?.id || donor?._id || '');
  const point = donor?.location?.coordinates;
  if (donor?.role !== 'donor' || !donorId || donor.active === false || !donor.available || donor.optIn !== true || donor.location?.source !== 'consented' || !validPoint(point) || !preliminaryCooldownPassed(donor.lastDonation, now.getTime())) return summary;

  for (const request of requests) {
    const compatible = RBC_DONORS_BY_RECIPIENT[request?.bloodGroup] || [];
    const requestPoint = request?.location?.coordinates;
    const stage = Math.max(1, Math.min(Number(request?.escalation?.stage) || 1, radiiKm.length));
    const radiusKm = Number(radiiKm[stage - 1]);
    if (!request?.verified || closedStatuses.has(request.status) || request.escalation?.stopReason || (request.requiredAt && new Date(request.requiredAt) <= now) || !compatible.includes(donor.bloodGroup) || !validPoint(requestPoint) || !Number.isFinite(radiusKm) || radiusKm <= 0) continue;

    summary.evaluated += 1;
    try {
      const result = await execute({requestId: request.id, bloodGroup: request.bloodGroup, location: requestPoint, radiusKm});
      const candidate = result?.matches?.find(match => String(match.donorId) === donorId);
      if (!candidate) continue;
      const claimed = await claimMatch(request, candidate, stage);
      if (!claimed) continue;
      summary.matched += 1;
      await notify(request, candidate, stage);
    } catch (error) {
      summary.failures.push({requestId: request.id, error: String(error?.message || error).slice(0, 200)});
    }
  }
  return summary;
}

function validPoint(point) {
  return Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) && point[0] >= -180 && point[0] <= 180 && point[1] >= -90 && point[1] <= 90;
}
