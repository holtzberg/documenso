import { describe, expect, it } from 'vitest';

import { completionAudience } from './completion-audience';

const signer = {
  id: 4,
  email: 'signer@example.test',
  envelopeId: 'env_one',
  role: 'SIGNER',
  signingStatus: 'SIGNED',
  documentDeletedAt: null,
} as const;

const cc = { ...signer, email: 'cc@example.test', id: 6, role: 'CC', signingStatus: 'NOT_SIGNED' } as const;
const otherSigner = { ...signer, id: 7, email: 'other@example.test' };
const envelope = {
  id: 'env_one',
  status: 'COMPLETED',
  deletedAt: null,
  recipients: [signer, cc, otherSigner],
} as const;
const enabled = { documentCompleted: true, ownerDocumentCompleted: true };
const request = { kind: 'signer-copy', recipientId: signer.id } as const;
const owner = 'staff@example.test';

describe('Signed document links', () => {
  it('sends a requested link only to the signed recipient, including when they are also the sender', () => {
    for (const sender of [owner, signer.email]) {
      expect(completionAudience(envelope, request, enabled, sender)).toEqual({
        shouldEmailOwner: false,
        recipients: [signer],
      });
    }
  });

  it('never falls back to sending the owner or the group if a copy cannot be sent', () => {
    const nobody = { shouldEmailOwner: false, recipients: [] };
    for (const recipientId of [cc.id, 991]) {
      expect(completionAudience(envelope, { ...request, recipientId }, enabled, owner)).toEqual(nobody);
    }
    const invalidCases: Partial<Parameters<typeof completionAudience>[0]>[] = [
      { status: 'PENDING' },
      { status: 'REJECTED' },
      { status: 'DRAFT' },
      { deletedAt: new Date() },
      { id: 'env_other' },
      { recipients: [{ ...signer, documentDeletedAt: new Date() }] },
      { recipients: [{ ...signer, signingStatus: 'NOT_SIGNED' }] },
      { recipients: [{ ...signer, role: 'VIEWER' }] },
    ];
    for (const change of invalidCases) {
      expect(completionAudience({ ...envelope, ...change }, request, enabled, owner)).toEqual(nobody);
    }
    expect(completionAudience(envelope, request, { ...enabled, documentCompleted: false }, owner)).toEqual(nobody);
  });

  it('keeps automatic delivery and avoids a duplicate when the sender is a recipient', () => {
    const automatic = { kind: 'automatic' } as const;
    expect(completionAudience(envelope, automatic, enabled, owner)).toEqual({
      shouldEmailOwner: true,
      recipients: [signer, cc, otherSigner],
    });
    expect(completionAudience(envelope, automatic, enabled, signer.email).shouldEmailOwner).toBe(false);
  });
});
