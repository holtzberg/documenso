import type { Envelope, Recipient } from '@prisma/client';

type CopyRecipient = Pick<Recipient, 'id' | 'envelopeId' | 'role' | 'signingStatus' | 'documentDeletedAt'>;
type CopyDocument = Pick<Envelope, 'status' | 'deletedAt'>;
export type CompletionDelivery = { kind: 'automatic' } | { kind: 'signer-copy'; recipientId: number };

export const canRequestSignedCopy = (document: CopyDocument, envelopeId: string, recipient: CopyRecipient) =>
  document.status === 'COMPLETED' &&
  document.deletedAt === null &&
  recipient.envelopeId === envelopeId &&
  recipient.documentDeletedAt === null &&
  recipient.role === 'SIGNER' &&
  recipient.signingStatus === 'SIGNED';

// A signer copy is a separate job. It must never fall back to a broadcast.
export const completionAudience = <T extends CopyRecipient & Pick<Recipient, 'email'>>(
  envelope: CopyDocument & { id: string; recipients: readonly T[] },
  delivery: CompletionDelivery,
  settings: { documentCompleted: boolean; ownerDocumentCompleted: boolean },
  ownerEmail: string,
) => {
  const automatic = delivery.kind === 'automatic';
  const shouldEmailOwner =
    automatic &&
    settings.ownerDocumentCompleted &&
    (!settings.documentCompleted || !envelope.recipients.some((recipient) => recipient.email === ownerEmail));

  const recipients = settings.documentCompleted
    ? envelope.recipients.filter(
        (recipient) =>
          delivery.kind === 'automatic' ||
          (recipient.id === delivery.recipientId && canRequestSignedCopy(envelope, envelope.id, recipient)),
      )
    : [];

  return { shouldEmailOwner, recipients };
};
