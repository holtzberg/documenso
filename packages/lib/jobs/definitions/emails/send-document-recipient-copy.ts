import { z } from 'zod';

import { ZRequestMetadataSchema } from '../../../universal/extract-request-metadata';
import type { JobDefinition } from '../../client/_internal/job';

const id = 'send.document.recipient.copy';
const schema = z.object({
  envelopeId: z.string().min(1),
  recipientId: z.number().int().positive(),
  requestMetadata: ZRequestMetadataSchema.optional(),
});

export const SEND_DOCUMENT_RECIPIENT_COPY_JOB_DEFINITION = {
  id,
  name: 'Email signed document link to signer',
  version: '1.0.0',
  trigger: {
    name: id,
    schema,
  },
  handler: async ({ payload, io }) => {
    const { recipientId, ...document } = schema.parse(payload);
    const handler = await import('./send-document-completed-emails.handler');

    await handler.run({
      payload: document,
      io,
      delivery: { kind: 'signer-copy', recipientId },
    });
  },
} as const satisfies JobDefinition<typeof id, z.infer<typeof schema>>;
