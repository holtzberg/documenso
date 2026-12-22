import { describe, expect, it } from 'vitest';

import { initialLeaseCopies, offersPaperSigning, supportsInitialLeaseCopies } from './abs-lease';

const id = 'env_example';
const reference = '43acb186-cf68-4e26-8bfa-1a4b72eea8b6';
const signer = {
  envelopeId: id,
  id: 1,
  role: 'SIGNER',
  signingStatus: 'NOT_SIGNED',
  sentAt: null,
  documentDeletedAt: null,
} as const;
const copy = { ...signer, id: 2, role: 'CC', signingStatus: 'SIGNED' } as const;
const packet = {
  id,
  externalId: `abs-packet-${reference}`,
  title: 'Advantage Business Systems — Reviewed lease packet',
  status: 'DRAFT',
  recipients: [signer, copy],
} as const;

describe('Reviewed ABS packet copies', () => {
  it('selects the copy for the first customer invitation while keeping it outside the signing workflow', () => {
    expect(initialLeaseCopies(packet, [signer])).toEqual([copy]);
    expect(supportsInitialLeaseCopies(packet)).toBe(true);
    expect(offersPaperSigning(packet)).toBe(false);
    expect(
      initialLeaseCopies({ ...packet, title: 'Advantage Business Systems — Reviewed LeaseFlex packet' }, [signer]),
    ).toEqual([copy]);
    expect(
      initialLeaseCopies({ ...packet, title: 'Advantage Business Systems — Reviewed purchase agreement packet' }, [
        signer,
      ]),
    ).toEqual([copy]);
  });

  it('does not notify a changed, deleted, previously sent, foreign or non-copy recipient', () => {
    const others = [
      copy,
      { ...copy, id: 3, sentAt: new Date() },
      { ...copy, id: 4, documentDeletedAt: new Date() },
      { ...copy, id: 5, envelopeId: 'env_other' },
      { ...copy, id: 6, signingStatus: 'NOT_SIGNED' },
    ];
    expect(initialLeaseCopies({ ...packet, recipients: [signer, ...others] }, [signer])).toEqual([copy]);
    expect(initialLeaseCopies(packet, [])).toEqual([]);
    expect(initialLeaseCopies(packet, [copy])).toEqual([]);
    expect(initialLeaseCopies({ ...packet, recipients: [signer, { ...signer, id: 7 }, copy] }, [signer])).toEqual([]);
    expect(initialLeaseCopies({ ...packet, status: 'PENDING' }, [signer])).toEqual([]);
  });

  it('requires the exact live title and reference, excluding isolated tests and unrelated envelopes', () => {
    expect(supportsInitialLeaseCopies({ ...packet, externalId: `abs-packet-test-${reference}` })).toBe(false);
    expect(supportsInitialLeaseCopies({ ...packet, title: 'Other document' })).toBe(false);
    expect(supportsInitialLeaseCopies({ ...packet, externalId: null })).toBe(false);
    expect(supportsInitialLeaseCopies({ ...packet, externalId: `abs-counter-${reference}` })).toBe(false);
    expect(
      supportsInitialLeaseCopies({
        title: 'Advantage Business Systems — post-funding ABS countersignature',
        externalId: `abs-counter-${reference}`,
      }),
    ).toBe(true);
  });

  it('retains the legacy lease copy selection', () => {
    const legacy = {
      ...packet,
      externalId: `abs-lease-${reference}`,
      title: 'Advantage Business Systems — Lease agreement',
    };
    expect(initialLeaseCopies(legacy, [signer])).toEqual([copy]);
    expect(offersPaperSigning(legacy)).toBe(true);
  });
});
