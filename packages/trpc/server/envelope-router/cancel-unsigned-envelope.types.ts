import { z } from 'zod';

import type { TrpcRouteMeta } from '../trpc';

export const cancelUnsignedEnvelopeMeta: TrpcRouteMeta = {
  openapi: {
    method: 'POST',
    path: '/envelope/cancel-unsigned',
    summary: 'Cancel an unsigned Legend packet',
    description: 'Cancel the exact pending packet only if it contains no signatures or initials.',
    tags: ['Envelope'],
  },
};

export const ZCancelUnsignedEnvelopeRequestSchema = z.object({
  envelopeId: z.string().min(1).max(128),
  expectedExternalId: z.string().regex(/^abs-packet-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i),
  reason: z.string().trim().max(500).optional(),
});

export const ZCancelUnsignedEnvelopeResponseSchema = z.object({
  envelopeId: z.string(),
  externalId: z.string(),
  status: z.literal('CANCELLED'),
  unsignedOnly: z.literal(true),
});
