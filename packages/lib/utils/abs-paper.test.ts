import { PDFDocument } from '@cantoo/pdf-lib';
import { describe, expect, it } from 'vitest';

import { paperLimit, validPaperScan } from '../server-only/pdf/paper-return';
import { canReturnPaper } from './abs-paper';

const lease = {
  id: 'env_fictional',
  title: 'Advantage Business Systems — Lease agreement',
  externalId: 'abs-lease-43acb186-cf68-4e26-8bfa-1a4b72eea8b6',
  internalVersion: 2,
  status: 'PENDING',
  deletedAt: null,
  type: 'DOCUMENT',
  authOptions: null,
} as const;
const signer = {
  role: 'SIGNER',
  envelopeId: lease.id,
  authOptions: null,
  signingStatus: 'NOT_SIGNED',
  documentDeletedAt: null,
  expiresAt: null,
  fields: [{ type: 'SIGNATURE', fieldMeta: { blueInk: true } }],
} as const;

describe('paper lease returns', () => {
  it('accepts only the active primary signer on a new guest lease', () => {
    expect(canReturnPaper(lease, signer)).toBe(true);
    for (const role of ['CC', 'VIEWER', 'ASSISTANT', 'APPROVER'] as const) {
      expect(canReturnPaper(lease, { ...signer, role })).toBe(false);
    }
    for (const status of ['REJECTED', 'CANCELLED', 'COMPLETED', 'DRAFT'] as const) {
      expect(canReturnPaper({ ...lease, status }, signer)).toBe(false);
    }
    expect(canReturnPaper(lease, { ...signer, expiresAt: new Date(0) })).toBe(false);
    expect(canReturnPaper(lease, { ...signer, fields: [] })).toBe(false);
    expect(canReturnPaper(lease, { ...signer, envelopeId: 'different' })).toBe(false);
    expect(canReturnPaper(lease, { ...signer, signingStatus: 'SIGNED' })).toBe(false);
    expect(
      canReturnPaper(
        { ...lease, authOptions: { globalAccessAuth: ['TWO_FACTOR_AUTH'], globalActionAuth: [] } },
        signer,
      ),
    ).toBe(false);
    expect(canReturnPaper({ ...lease, externalId: null }, signer)).toBe(false);
    expect(canReturnPaper({ ...lease, deletedAt: new Date(0) }, signer)).toBe(false);
  });

  it('accepts ordinary scans but rejects active, malformed or oversized PDFs', async () => {
    const doc = await PDFDocument.create();
    doc.addPage().drawText('TEST ONLY');
    expect(await validPaperScan(await doc.save())).toBe(true);
    doc.addJavaScript('test', 'void 0');
    expect(await validPaperScan(await doc.save())).toBe(false);
    expect(await validPaperScan(Buffer.from('invalid file'))).toBe(false);
    expect(await validPaperScan(new Uint8Array(paperLimit + 1))).toBe(false);
  });
});
