import type { Envelope, Recipient } from '@prisma/client';
import { isHomeFrontLease } from './abs-lease';
import { extractDocumentAuthMethods } from './document-auth';
import { isRecipientExpired } from './recipients';

type Lease = Pick<
  Envelope,
  'id' | 'status' | 'deletedAt' | 'title' | 'externalId' | 'type' | 'authOptions' | 'internalVersion'
>;
type Holder = Pick<
  Recipient,
  'role' | 'envelopeId' | 'authOptions' | 'signingStatus' | 'documentDeletedAt' | 'expiresAt'
> & {
  fields: ReadonlyArray<{ type: string; fieldMeta: unknown }>;
};

export const canReturnPaper = (lease: Lease, recipient: Holder) => {
  if (
    !isHomeFrontLease(lease) ||
    lease.type !== 'DOCUMENT' ||
    lease.internalVersion !== 2 ||
    lease.deletedAt !== null ||
    lease.status !== 'PENDING' ||
    lease.id !== recipient.envelopeId ||
    recipient.documentDeletedAt !== null ||
    recipient.role !== 'SIGNER' ||
    recipient.signingStatus !== 'NOT_SIGNED' ||
    isRecipientExpired(recipient)
  ) {
    return false;
  }
  const auth = extractDocumentAuthMethods({
    documentAuth: lease.authOptions,
    recipientAuth: recipient.authOptions,
  });
  return (
    !auth.recipientAccessAuthRequired &&
    !auth.recipientActionAuthRequired &&
    recipient.fields.some(
      ({ type, fieldMeta }) =>
        type === 'SIGNATURE' &&
        fieldMeta !== null &&
        typeof fieldMeta === 'object' &&
        'blueInk' in fieldMeta &&
        fieldMeta.blueInk === true,
    )
  );
};
