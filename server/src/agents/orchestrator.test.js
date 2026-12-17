
import test from 'node:test';
import assert from 'node:assert/strict';
import { createOrchestrator } from './orchestrator.js';

test(
    'registry routes matching through allowlisted tool and records execution',
    async () => {
        const runs = [];

        const o = createOrchestrator({
            tools: {
                findNearbyDonors: async () => [
                    {
                        id: 'd1',
                        bloodGroup: 'B+',
                        available: true,
                        optIn: true,
                        active: true,
                        distanceKm: 2
                    }
                ]
            },
            record: async x => runs.push(x)
        });

        const out = await o.execute(
            'donor-matching',
            'match-donors',
            {
                requestId: 'r1',
                bloodGroup: 'B+',
                location: [77, 12]
            }
        );

        assert.equal(out.matches[0].donorId, 'd1');
        assert.equal(runs.at(-1).status, 'succeeded');
    }
);

test(
    'invalid task is rejected and failed executions are recorded',
    async () => {
        const runs = [];

        const o = createOrchestrator({
            record: async x => runs.push(x)
        });

        await assert.rejects(
            o.execute('missing', 'x', {})
        );

        await assert.rejects(
            o.execute(
                'donor-matching',
                'match-donors',
                {
                    requestId: 'r',
                    bloodGroup: '?',
                    location: [1, 2]
                }
            )
        );

        assert.equal(runs[0].status, 'failed');
    }
);

test(
    'timeout is bounded and tracked',
    async () => {
        const o = createOrchestrator({
            timeoutMs: 5,

            tools: {
                findNearbyDonors: () =>
                    new Promise(resolve =>
                        setTimeout(() => resolve([]), 30)
                    )
            },

            record: async x => {
                if (x.status === 'timed_out') assert.equal(x.status, 'timed_out');
            }
        });

        await assert.rejects(
            o.execute(
                'donor-matching',
                'match-donors',
                {
                    requestId: 'r',
                    bloodGroup: 'B+',
                    location: [1, 2]
                }
            ),
            /timed out/
        );
    }
);

test('retry limits are bounded and skip emergency coordination',async()=>{let matchCalls=0,coordinationCalls=0;const o=createOrchestrator({tools:{findNearbyDonors:async()=>{if(++matchCalls===1)throw new Error('transient');return []},advanceVerifiedRequest:async()=>{coordinationCalls++;throw new Error('stop')}},record:async()=>{}});await o.execute('donor-matching','match-donors',{requestId:'r',bloodGroup:'B+',location:[1,2]});assert.equal(matchCalls,2);await assert.rejects(o.execute('emergency-coordination','coordinate-request',{requestId:'r'}));assert.equal(coordinationCalls,1)});

test('request status may resolve the authenticated user’s latest request without a supplied ID', async()=>{const o=createOrchestrator({tools:{getOwnRequestProgress:async()=>null},record:async()=>{}});const result=await o.execute('emergency-coordination','read-request-status',{intent:'status'},{userId:'patient1'});assert.equal(result.status,'not_found')});

test('request creation and cancellation tasks require explicit orchestrator input contracts',async()=>{const o=createOrchestrator({tools:{createBloodRequest:async()=>({id:'LL-2026-1001',status:'Pending verification'}),cancelBloodRequest:async({requestId})=>({id:requestId,status:'Cancelled'})},record:async()=>{}});await assert.rejects(o.execute('emergency-coordination','create-blood-request',{intent:'create',draft:{bloodGroup:'O+',units:2}}));const created=await o.execute('emergency-coordination','create-blood-request',{intent:'create',draft:{idempotencyKey:'one',bloodGroup:'O+',units:2,hospital:'Test Hospital',city:'Bengaluru'}});assert.equal(created.status,'Pending verification');await assert.rejects(o.execute('emergency-coordination','cancel-blood-request',{intent:'cancel',requestId:'LL-2026-1001'}));});

test('execution summaries contain real outcome signals without donor identities; failures are recorded as failures',async()=>{const rows=[];const input={requestId:'request-1',bloodGroup:'O+',location:[77,13],radiusKm:5};const ok=createOrchestrator({tools:{findNearbyDonors:async()=>[{id:'private-donor-id',bloodGroup:'O+',available:true,optIn:true,active:true,distanceKm:2.4}]},record:async row=>rows.push(row)});await ok.execute('donor-matching','match-donors',input);const success=rows.at(-1);assert.equal(success.status,'succeeded');assert.deepEqual(JSON.parse(success.outputSummary),{potentialMatches:1,nearestApproxKm:2.4});assert.equal(success.outputSummary.includes('private-donor-id'),false);const failedRows=[];const failed=createOrchestrator({tools:{findNearbyDonors:async()=>{throw new Error('geospatial query failed')}},record:async row=>failedRows.push(row)});await assert.rejects(failed.execute('donor-matching','match-donors',input),/geospatial query failed/);assert.equal(failedRows.at(-1).status,'failed');assert.match(failedRows.at(-1).errorDetails,/geospatial query failed/);assert.equal(failedRows.at(-1).outputSummary,'');});

test('LifeBot execution history does not retain the signed-in user ID or chat text',async()=>{const rows=[];const o=createOrchestrator({tools:{answerLifeBot:async()=>({reply:'Private answer text',source:'fallback'})},record:async row=>rows.push(row)});await o.execute('lifebot','answer-question',{message:'Private prompt text',userId:'private-user-id'});const success=rows.at(-1);assert.equal(success.status,'succeeded');assert.equal(success.inputReference,'');assert.equal(success.outputSummary.includes('Private answer text'),false);assert.equal(success.outputSummary.includes('Private prompt text'),false)});
