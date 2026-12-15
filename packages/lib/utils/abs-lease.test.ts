import { describe, expect, it } from 'vitest';

import { assertRecipientCanComplete } from '../server-only/document/assert-recipient-can-complete';
import { initialLeaseCopies, isLeaseCopy, offersPaperSigning } from './abs-lease';

const id = 'env_lease';
const reference = '43acb186-cf68-4e26-8bfa-1a4b72eea8b6';
const signer = {
  envelopeId: id,
  id: 1,
  role: 'SIGNER',
  signingStatus: 'NOT_SIGNED',
  sentAt: null,
  documentDeletedAt: null,
  expiresAt: null,
} as const;
const cc = { ...signer, id: 2, role: 'CC', signingStatus: 'SIGNED' } as const;
const lease = {
  id,
  externalId: `abs-lease-${reference}`,
  title: 'Advantage Business Systems — Lease agreement',
  status: 'DRAFT',
  recipients: [signer, cc],
} as const;

describe('Home Front lease recipients', () => {
  it('offers the original PDF for leases and the approved trial without changing other documents', () => {
    expect(offersPaperSigning(lease)).toBe(true);
    expect(
      offersPaperSigning({
        externalId: `abs-test-${reference}`,
        title: 'ABS Sign internal test only - no agreement',
      }),
    ).toBe(true);
    expect(offersPaperSigning({ ...lease, externalId: null })).toBe(false);
    expect(offersPaperSigning({ ...lease, title: 'Other packet' })).toBe(false);
  });

  it('delivers a separate copy once, only alongside a real first signer invitation', () => {
    const another = { ...cc, id: 3 };
    expect(initialLeaseCopies({ ...lease, recipients: [signer, cc, another] }, [signer])).toEqual([cc, another]);
    expect(initialLeaseCopies(lease, [])).toEqual([]);
    expect(initialLeaseCopies(lease, [cc])).toEqual([]);
    expect(initialLeaseCopies({ ...lease, status: 'PENDING' }, [signer])).toEqual([]);
    expect(initialLeaseCopies({ ...lease, externalId: null }, [signer])).toEqual([]);
    expect(initialLeaseCopies({ ...lease, recipients: [signer, { ...signer, id: 4 }, cc] }, [signer])).toEqual([]);
    expect(isLeaseCopy(id, { ...cc, sentAt: new Date() })).toBe(false);
    expect(isLeaseCopy(id, { ...cc, documentDeletedAt: new Date() })).toBe(false);
    expect(isLeaseCopy('env_other', cc)).toBe(false);
    expect(isLeaseCopy(id, signer)).toBe(false);
  });

  it('blocks the CC from completing even if their signing status was reset', () => {
    const pending = { id, status: 'PENDING' } as const;
    expect(() => assertRecipientCanComplete(pending, signer)).not.toThrow();
    expect(() => assertRecipientCanComplete(pending, cc)).toThrow(/copy recipient/);
    expect(() => assertRecipientCanComplete(pending, { ...cc, signingStatus: 'NOT_SIGNED' })).toThrow(/copy recipient/);
  });
});
