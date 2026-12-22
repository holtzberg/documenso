type CancellationEnvelope = {
  externalId: string | null;
  status: string;
  deletedAt: Date | null;
  recipients: readonly { role: string; signingStatus: string; signedAt?: Date | null }[];
  fields: readonly { type: string; inserted: boolean }[];
};

export const unsignedCancellationProblem = (envelope: CancellationEnvelope, expectedExternalId: string) => {
  if (envelope.externalId !== expectedExternalId || envelope.deletedAt) {
    return 'The signing request identity changed. Review the current packet.';
  }

  if (!['PENDING', 'CANCELLED'].includes(envelope.status)) {
    return 'Only an unsigned pending packet can be cancelled and replaced.';
  }

  if (
    envelope.recipients.some(
      (recipient) => recipient.role !== 'CC' && (recipient.signingStatus === 'SIGNED' || recipient.signedAt != null),
    ) ||
    envelope.fields.some((field) => field.inserted && ['SIGNATURE', 'FREE_SIGNATURE', 'INITIALS'].includes(field.type))
  ) {
    return 'This packet already contains a signature or initials. Keep the original and review the signed documents.';
  }

  return null;
};
