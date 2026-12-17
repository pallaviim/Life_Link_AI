
import test from 'node:test';
import assert from 'node:assert/strict';

import { donorMatchingAgent } from './donorMatchingAgent.js';
import { emergencyCoordinationAgent } from './emergencyCoordinationAgent.js';
import { bloodPredictionAgent } from './bloodPredictionAgent.js';
import { lifeBotAgent } from './lifeBotAgent.js';
import { documentVerificationAgent } from './documentVerificationAgent.js';


test(
  'matching ranks by distance and rejects incompatible, unavailable or opted-out donors',
  async () => {
    const out = await donorMatchingAgent.execute(
      {
        requestId: 'r',
        bloodGroup: 'B+',
        location: [77, 12],
        radiusKm: 10
      },
      {
        findNearbyDonors: async () => [
          {
            id: 'near',
            bloodGroup: 'B+',
            available: true,
            optIn: true,
            distanceKm: 2
          },
          {
            id: 'far',
            bloodGroup: 'B+',
            available: true,
            optIn: true,
            distanceKm: 8
          },
          {
            id: 'no',
            bloodGroup: 'AB+',
            available: true,
            optIn: true,
            distanceKm: 1
          },
          {
            id: 'busy',
            bloodGroup: 'B+',
            available: false,
            optIn: true,
            distanceKm: 1
          },
          {
            id: 'no-consent',
            bloodGroup: 'B+',
            available: true,
            optIn: false,
            distanceKm: 1
          }
        ]
      }
    );

    assert.deepEqual(
      out.matches.map(x => x.donorId),
      ['near', 'far']
    );

    assert.equal(
      out.matches[0].screeningStatus,
      'PRELIMINARY_ONLY'
    );
  }
);


test(
  'matching handles empty candidate list and missing locations',
  async () => {
    assert.deepEqual(
      (
        await donorMatchingAgent.execute(
          {
            requestId: 'r',
            bloodGroup: 'B+',
            location: [1, 2]
          },
          {
            findNearbyDonors: async () => []
          }
        )
      ).matches,
      []
    );

    await assert.rejects(
      donorMatchingAgent.execute(
        {
          requestId: 'r',
          bloodGroup: 'B+'
        },
        {}
      ),
      /Invalid/
    );
  }
);


test(
  'emergency agent delegates only a verified workflow tool',
  async () => {
    let seen;

    const out = await emergencyCoordinationAgent.execute(
      {
        requestId: 'r1'
      },
      {
        advanceVerifiedRequest: async id => {
          seen = id;

          return {
            stage: 2,
            status: 'Donors notified'
          };
        }
      }
    );

    assert.equal(seen, 'r1');

    assert.deepEqual(
      out,
      {
        requestId: 'r1',
        stage: 2,
        status: 'Donors notified'
      }
    );

    await assert.rejects(
      emergencyCoordinationAgent.execute({}, {}),
      /requestId/
    );
  }
);

test('emergency agent delegates create and cancel tasks to authorized tools',async()=>{let created,cancelled;const tools={createBloodRequest:async x=>(created=x,{id:'LL-2026-1010',status:'Pending verification',createdAt:'2026-12-16',location:{}}),cancelBloodRequest:async x=>(cancelled=x,{id:x.requestId,status:'Cancelled'})};const create=await emergencyCoordinationAgent.execute({intent:'create',draft:{bloodGroup:'O+',units:2}},{...tools});assert.equal(create.requestId,'LL-2026-1010');assert.equal(created.bloodGroup,'O+');const cancel=await emergencyCoordinationAgent.execute({intent:'cancel',requestId:'LL-2026-1010',idempotencyKey:'key'},{...tools});assert.equal(cancel.status,'Cancelled');assert.equal(cancelled.requestId,'LL-2026-1010')});


test(
  'prediction agent persists only real predictions and passes through insufficient history',
  async () => {
    let saved = 0;

    const tools = {
      loadHistoricalDemand: async () => [],

      forecastService: async () => ({
        status: 'insufficient_data',
        predictions: []
      }),

      savePredictions: async () => saved++
    };

    const out = await bloodPredictionAgent.execute(
      {},
      tools
    );

    assert.equal(
      out.status,
      'insufficient_data'
    );

    assert.equal(saved, 0);

    tools.forecastService = async () => ({
      status: 'ok',
      predictions: [
        {
          bloodGroup: 'B+',
          estimatedDemand: 4
        }
      ]
    });

    await bloodPredictionAgent.execute(
      {},
      tools
    );

    assert.equal(saved, 1);
  }
);


test(
  'LifeBot uses authenticated request tool and returns safe fallback output',
  async () => {
    let user;

    const out = await lifeBotAgent.execute(
      {
        message: 'What is my request status?',
        userId: 'patient1',
        role: 'patient'
      },
      {
        getUserRequestStatus: async x => {
          user = x.userId;

          return {
            id: 'r1',
            status: 'Pending verification'
          };
        },

        answerLifeBot: async x => ({
          reply: `status ${x.authorizedContext.request.status}`,
          source: 'fallback'
        })
      }
    );

    assert.equal(user, 'patient1');

    assert.match(
      out.reply,
      /Pending verification/
    );
  }
);

test('LifeBot preserves multi-turn history for the configured answer tool',async()=>{const history=[{role:'user',content:'How does verification work?'},{role:'assistant',content:'An authorized reviewer checks it.'}];let received;await lifeBotAgent.execute({message:'What happens after that?',history,userId:'patient1'},{answerLifeBot:async input=>(received=input,{reply:'The request can then enter coordination.',source:'fallback'})});assert.deepEqual(received.history,history);assert.equal(received.userId,'patient1')});


test(
  'document agent extracts fields and always leaves verification pending',
  async () => {
    let saved;

    const tools = {
      readAuthorizedDocument: async () => ({
        request: {
          bloodGroup: 'B+',
          units: 2
        }
      }),

      runOcr: async () =>
        'Hospital: City Care\n' +
        'Patient Name: Sam\n' +
        'Blood group: B+\n' +
        'Units: 2\n' +
        'Doctor: Dr Rao\n' +
        '2026-12-16\n' +
        'Request ID: LL-2026-1234',

      saveExtraction: async (id, x) => {
        saved = x;
      }
    };

    const out = await documentVerificationAgent.execute(
      {
        documentId: 'd1'
      },
      tools
    );

    assert.equal(
      out.verificationStatus,
      'PENDING_REVIEW'
    );

    assert.equal(
      out.extractedFields.bloodGroup,
      'B+'
    );

    assert.deepEqual(
      out.issues,
      []
    );

    assert.equal(
      saved.verificationStatus,
      'PENDING_REVIEW'
    );
  }
);
