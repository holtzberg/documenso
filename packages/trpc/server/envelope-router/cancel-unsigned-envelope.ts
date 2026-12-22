import { cancelDocument } from '@documenso/lib/server-only/document/cancel-document';

import { authenticatedProcedure } from '../trpc';
import {
  cancelUnsignedEnvelopeMeta,
  ZCancelUnsignedEnvelopeRequestSchema,
  ZCancelUnsignedEnvelopeResponseSchema,
} from './cancel-unsigned-envelope.types';

export const cancelUnsignedEnvelopeRoute = authenticatedProcedure
  .meta(cancelUnsignedEnvelopeMeta)
  .input(ZCancelUnsignedEnvelopeRequestSchema)
  .output(ZCancelUnsignedEnvelopeResponseSchema)
  .mutation(async ({ input, ctx }) => {
    const envelope = await cancelDocument({
      id: {
        type: 'envelopeId',
        id: input.envelopeId,
      },
      userId: ctx.user.id,
      teamId: ctx.teamId,
      reason: input.reason,
      requestMetadata: ctx.metadata,
      unsignedOnly: {
        externalId: input.expectedExternalId,
      },
    });

    return {
      envelopeId: envelope.id,
      externalId: input.expectedExternalId,
      status: 'CANCELLED' as const,
      unsignedOnly: true as const,
    };
  });
