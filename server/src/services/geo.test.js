import test from 'node:test';import assert from 'node:assert/strict';
import{DEMO_CITY_CENTERS,demoPoint,haversineKm,isValidPoint,publicApproximation}from'./geo.js';
import{RBC_DONORS_BY_RECIPIENT,preliminaryCooldownPassed}from'./matching.js';

test('coordinate validation rejects absent and out-of-range points',()=>{assert.equal(isValidPoint(12.9,77.5),true);assert.equal(isValidPoint(91,0),false);assert.equal(isValidPoint(0,-181),false);assert.equal(isValidPoint(undefined,3),false)});
test('distance is zero for same point and near 1.1 km per latitude minute',()=>{assert.equal(haversineKm([77.5,12.9],[77.5,12.9]),0);const km=haversineKm([77.5,12],[77.5,12.01]);assert.ok(km>1.0&&km<1.2)});
test('demo points are deterministic, city-specific and explicitly marked',()=>{const a=demoPoint('Mysuru',1),b=demoPoint('Mysuru',1),c=demoPoint('Bengaluru',1);assert.deepEqual(a,b);assert.equal(a.source,'demo');assert.notDeepEqual(a.coordinates,c.coordinates)});
test('public donor coordinates are offset and do not mutate stored coordinates',()=>{const stored=[77.5946,12.9716],shown=publicApproximation(stored,'d1');assert.notDeepEqual(shown,stored);assert.deepEqual(stored,[77.5946,12.9716]);assert.ok(shown.every(Number.isFinite))});
test('recipient red-cell reference is explicit and does not cross product groups',()=>{assert.deepEqual(RBC_DONORS_BY_RECIPIENT['O+'],['O-','O+']);assert.ok(RBC_DONORS_BY_RECIPIENT['AB+'].includes('O-'));assert.equal(RBC_DONORS_BY_RECIPIENT['O+'].includes('AB+'),false)});
test('cooldown is a preliminary screen only and rejects recent donations',()=>{const now=Date.now();assert.equal(preliminaryCooldownPassed(new Date(now-89*86400000),now),false);assert.equal(preliminaryCooldownPassed(new Date(now-91*86400000),now),true);assert.equal(preliminaryCooldownPassed(null,now),true)});
test('demo center catalog has coordinates for all seeded cities',()=>{assert.equal(Object.keys(DEMO_CITY_CENTERS).length,5)});
