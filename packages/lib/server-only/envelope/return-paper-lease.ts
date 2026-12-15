import { createHash } from 'node:crypto';

import { prisma } from '@documenso/prisma';
import type { Prisma } from '@prisma/client';

import { NEXT_PUBLIC_WEBAPP_URL } from '../../constants/app';
import { extractRequestMetadata } from '../../universal/extract-request-metadata';
import { canReturnPaper } from '../../utils/abs-paper';
import { encryptSecondaryData } from '../crypto/encrypt';
import { paperLimit, validPaperScan } from '../pdf/paper-return';
import { paperReturnRateLimit } from '../rate-limit/rate-limits';
import { assertSenderNotDisabled } from '../user/assert-user-not-disabled';
import { lockEnvelope } from './lock-envelope';

const findSigner = (db: Prisma.TransactionClient, token: string) =>
  db.recipient.findFirst({
    where: {
      token,
      role: 'SIGNER',
      documentDeletedAt: null,
      signingStatus: 'NOT_SIGNED',
    },
    include: {
      envelope: {
        include: {
          paperReturn: {
            select: {
              sha256: true,
            },
          },
        },
      },
      fields: {
        where: {
          type: 'SIGNATURE',
        },
        select: {
          type: true,
          fieldMeta: true,
        },
      },
    },
  });

export const returnPaperLease = async (request: Request, token: string) => {
  if (
    !token ||
    request.method !== 'POST' ||
    request.headers.get('Origin') !== new URL(NEXT_PUBLIC_WEBAPP_URL()).origin
  ) {
    return 'unavailable' as const;
  }
  try {
    const signer = await findSigner(prisma, token);
    if (!signer || !canReturnPaper(signer.envelope, signer)) {
      return 'unavailable' as const;
    }
    await assertSenderNotDisabled({ userId: signer.envelope.userId });
    const limit = await paperReturnRateLimit.check({
      ip: extractRequestMetadata(request).ipAddress ?? 'unknown',
      identifier: String(signer.id),
    });
    if (limit.isLimited) {
      return 'limited' as const;
    }

    // The upload is the raw PDF, never a URL. Bound actual bytes as well as the declared size.
    if (
      !request.body ||
      request.headers.get('Content-Type') !== 'application/pdf' ||
      Number(request.headers.get('Content-Length')) > paperLimit
    ) {
      return 'invalid' as const;
    }
    const stream = request.body.getReader();
    let size = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { value, done } = await stream.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > paperLimit) {
        await stream.cancel();
        return 'invalid' as const;
      }
      chunks.push(value);
    }
    const pdf = Buffer.concat(chunks);
    if (!(await validPaperScan(pdf))) {
      return 'invalid' as const;
    }
    const sha256 = createHash('sha256').update(pdf).digest('hex');
    const encryptedPdf = encryptSecondaryData({ data: pdf.toString('base64') });
    // The same lock serializes paper returns and online completion.
    return await prisma.$transaction(async (tx) => {
      await lockEnvelope(tx, signer.envelopeId);
      const current = await findSigner(tx, token);
      if (
        !current ||
        current.id !== signer.id ||
        current.envelopeId !== signer.envelopeId ||
        !canReturnPaper(current.envelope, current)
      ) {
        return 'unavailable' as const;
      }
      if (current.envelope.paperReturn) {
        return current.envelope.paperReturn.sha256 === sha256 ? ('received' as const) : ('existing' as const);
      }
      await tx.absPaperReturn.create({
        data: {
          envelopeId: signer.envelopeId,
          recipientId: signer.id,
          sha256,
          encryptedPdf,
        },
        select: {
          envelopeId: true,
        },
      });
      await tx.recipient.update({
        where: {
          id: signer.id,
        },
        data: {
          nextReminderAt: null,
        },
      });
      return 'received' as const;
    });
  } catch {
    return 'unavailable' as const;
  }
};
