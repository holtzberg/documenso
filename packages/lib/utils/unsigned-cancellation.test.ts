import { expect, it } from 'vitest';

import { unsignedCancellationProblem } from './unsigned-cancellation';

const externalId = 'abs-packet-10000000-0000-4000-8000-000000000001';
const envelope = {
  externalId,
  status: 'PENDING',
  deletedAt: null,
  recipients: [
    { role: 'SIGNER', signingStatus: 'NOT_SIGNED', signedAt: null },
    { role: 'CC', signingStatus: 'SIGNED', signedAt: new Date('2026-01-01T00:00:00Z') },
  ],
  fields: [{ type: 'SIGNATURE', inserted: false }],
};

it('permits an unsigned pending packet and an already cancelled retry while ignoring pre-completed copies', () => {
  expect(unsignedCancellationProblem(envelope, externalId)).toBeNull();
  expect(unsignedCancellationProblem({ ...envelope, status: 'CANCELLED' }, externalId)).toBeNull();
});

it('protects completed, deleted, unrelated and non-pending packets', () => {
  for (const status of ['COMPLETED', 'DRAFT', 'REJECTED']) {
    expect(unsignedCancellationProblem({ ...envelope, status }, externalId)).toMatch(/unsigned pending/);
  }
  expect(unsignedCancellationProblem(envelope, `${externalId}-other`)).toMatch(/identity changed/);
  expect(unsignedCancellationProblem({ ...envelope, deletedAt: new Date() }, externalId)).toMatch(/identity changed/);
});

it('protects a signature entered before Finish, a completed signer and a previously cancelled signed packet', () => {
  for (const type of ['SIGNATURE', 'FREE_SIGNATURE', 'INITIALS']) {
    for (const status of ['PENDING', 'CANCELLED']) {
      expect(
        unsignedCancellationProblem({ ...envelope, status, fields: [{ type, inserted: true }] }, externalId),
      ).toMatch(/already contains a signature/);
    }
  }
  for (const recipient of [
    { role: 'SIGNER', signingStatus: 'SIGNED', signedAt: null },
    { role: 'SIGNER', signingStatus: 'NOT_SIGNED', signedAt: new Date() },
  ]) {
    expect(unsignedCancellationProblem({ ...envelope, recipients: [recipient] }, externalId)).toMatch(
      /already contains a signature/,
    );
  }
});
