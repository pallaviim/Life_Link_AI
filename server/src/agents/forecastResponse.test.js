import test from 'node:test';
import assert from 'node:assert/strict';
import { validateForecastResponse } from './forecastResponse.js';

test('accepts valid forecasts and honest insufficient-history responses',()=>{
  const forecast={status:'ok',predictions:[{bloodGroup:'O+',region:'Bengaluru',periodStart:'2026-12-17',periodEnd:'2027-01-16',estimatedDemand:11,evaluation:{maeUnits:1.2}}]};
  assert.equal(validateForecastResponse(forecast),forecast);
  assert.deepEqual(validateForecastResponse({status:'insufficient_data',reason:'No history',predictions:[]}).predictions,[]);
});

test('rejects malformed and fabricated forecast response shapes',()=>{
  assert.throws(()=>validateForecastResponse({status:'ok',predictions:[]}));
  assert.throws(()=>validateForecastResponse({status:'insufficient_data',reason:'No history',predictions:[{estimatedDemand:5}]}));
  assert.throws(()=>validateForecastResponse({status:'ok',predictions:[{bloodGroup:'X',region:'Bengaluru',estimatedDemand:4,periodStart:'x',periodEnd:'y',evaluation:{maeUnits:0}}]}));
});
