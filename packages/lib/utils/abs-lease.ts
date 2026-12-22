import type { Envelope, Recipient } from '@prisma/client';

type Packet = Pick<Envelope, 'externalId' | 'title'>;
type Copy = Pick<Recipient, 'envelopeId' | 'role' | 'documentDeletedAt' | 'signingStatus' | 'id' | 'sentAt'>;
const leaseReference = /^abs-lease-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const trialReference = /^abs-test-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const packetReference = /^abs-packet-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const counterReference = /^abs-counter-[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const packetTitles = new Set([
  'Advantage Business Systems — Reviewed lease packet',
  'Advantage Business Systems — Reviewed LeaseFlex packet',
  'Advantage Business Systems — Reviewed purchase agreement packet',
]);

export const isHomeFrontLease = ({ title, externalId }: Packet) =>
  title === 'Advantage Business Systems — Lease agreement' && leaseReference.test(externalId ?? '');

export const supportsInitialLeaseCopies = (packet: Packet) =>
  isHomeFrontLease(packet) ||
  (packetTitles.has(packet.title) && packetReference.test(packet.externalId ?? '')) ||
  (packet.title === 'Advantage Business Systems — post-funding ABS countersignature' &&
    counterReference.test(packet.externalId ?? ''));

export const offersPaperSigning = (packet: Packet) =>
  isHomeFrontLease(packet) ||
  (packet.title === 'ABS Sign internal test only - no agreement' && trialReference.test(packet.externalId ?? ''));

// Documenso creates CC rows already actioned. They never need to sign, approve or mark as viewed.
export const isLeaseCopy = (envelopeId: string, recipient: Copy) =>
  recipient.envelopeId === envelopeId &&
  recipient.role === 'CC' &&
  recipient.documentDeletedAt === null &&
  recipient.sentAt === null &&
  recipient.signingStatus === 'SIGNED';

export const initialLeaseCopies = <T extends Copy>(
  envelope: Packet & Pick<Envelope, 'id' | 'status'> & { recipients: readonly T[] },
  invitations: readonly Pick<Recipient, 'id' | 'role'>[],
) => {
  if (
    !supportsInitialLeaseCopies(envelope) ||
    envelope.status !== 'DRAFT' ||
    invitations.length !== 1 ||
    invitations[0].role !== 'SIGNER' ||
    envelope.recipients.filter((recipient) => recipient.role !== 'CC').length !== 1 ||
    !envelope.recipients.some((recipient) => recipient.role === 'SIGNER' && recipient.id === invitations[0].id)
  ) {
    return [];
  }

  return envelope.recipients.filter((recipient) => isLeaseCopy(envelope.id, recipient));
};
