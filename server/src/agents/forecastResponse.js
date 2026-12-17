const GROUPS=new Set(['O+','O-','A+','A-','B+','B-','AB+','AB-']);

export function validateForecastResponse(result){
  if(!result||typeof result!=='object'||!['ok','insufficient_data'].includes(result.status)||!Array.isArray(result.predictions))throw new Error('Forecast service returned an invalid response');
  if(result.status==='insufficient_data'){
    if(result.predictions.length||typeof result.reason!=='string')throw new Error('Forecast service returned predictions without sufficient history');
    return result;
  }
  if(!result.predictions.length||result.predictions.some(p=>!p||!GROUPS.has(p.bloodGroup)||typeof p.region!=='string'||!p.region.trim()||!Number.isFinite(p.estimatedDemand)||p.estimatedDemand<0||typeof p.periodStart!=='string'||typeof p.periodEnd!=='string'||!p.evaluation||!Number.isFinite(p.evaluation.maeUnits)||p.evaluation.maeUnits<0))throw new Error('Forecast service returned invalid prediction fields');
  return result;
}
