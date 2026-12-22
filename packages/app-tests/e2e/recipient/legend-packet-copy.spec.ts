import { NEXT_PUBLIC_WEBAPP_URL } from '@documenso/lib/constants/app';
import { completeDocumentWithToken } from '@documenso/lib/server-only/document/complete-document-with-token';
import { prisma } from '@documenso/prisma';
import { seedPendingDocumentWithFullFields } from '@documenso/prisma/seed/documents';
import { seedUser } from '@documenso/prisma/seed/users';
import { expect, test } from '@playwright/test';
import { DocumentStatus, RecipientRole, SigningStatus } from '@prisma/client';

const seedPacketCopy = async () => {
  const { user, team } = await seedUser();
  const { document, recipients } = await seedPendingDocumentWithFullFields({
    owner: user,
    teamId: team.id,
    recipients: ['signer@example.com', 'copy@example.com'],
    recipientsCreateOptions: [
      {
        role: RecipientRole.SIGNER,
        signingStatus: SigningStatus.NOT_SIGNED,
        signedAt: null,
      },
      {
        role: RecipientRole.CC,
        signingStatus: SigningStatus.SIGNED,
        signedAt: null,
      },
    ],
    fields: [],
    updateDocumentOptions: {
      title: 'Advantage Business Systems — Reviewed lease packet',
      externalId: `abs-packet-${crypto.randomUUID()}`,
    },
  });
  const copy = recipients.find((recipient) => recipient.role === RecipientRole.CC);
  const signer = recipients.find((recipient) => recipient.role === RecipientRole.SIGNER);

  if (!copy || !signer) {
    throw new Error('Missing seeded packet recipients');
  }

  return { document, copy, signer };
};

test('[LEGEND_COPY]: a copied recipient can read the pending packet but cannot sign it', async ({ page, request }) => {
  const { document, copy, signer } = await seedPacketCopy();

  await page.goto(`${NEXT_PUBLIC_WEBAPP_URL()}/sign/${copy.token}/complete`);
  await expect(page.getByRole('heading', { name: 'View-only lease copy' })).toBeVisible();

  const preview = page.getByRole('link', { name: 'View lease', exact: true });
  await expect(preview).toBeVisible();
  const previewUrl = await preview.getAttribute('href');

  if (!previewUrl) {
    throw new Error('Missing recipient PDF URL');
  }

  const pdf = await request.get(previewUrl);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');

  await expect(
    completeDocumentWithToken({
      token: copy.token,
      id: { type: 'envelopeId', id: document.id },
    }),
  ).rejects.toThrow(/copy recipient/);

  const unchangedSigner = await prisma.recipient.findUniqueOrThrow({
    where: {
      id: signer.id,
    },
  });
  expect(unchangedSigner.signingStatus).toBe(SigningStatus.NOT_SIGNED);
});

test('[LEGEND_COPY]: the preview remains bound to its recipient and cancelled packets stay unavailable', async ({
  page,
  request,
}) => {
  const { document, copy } = await seedPacketCopy();
  const other = await seedPacketCopy();
  const foreignItem = await prisma.envelopeItem.findFirstOrThrow({
    where: {
      envelopeId: other.document.id,
    },
  });
  const foreignUrl = `${NEXT_PUBLIC_WEBAPP_URL()}/api/files/token/${copy.token}/envelope/${other.document.id}/envelopeItem/${foreignItem.id}/dataId/${foreignItem.documentDataId}/initial/item.pdf`;
  const foreignPdf = await request.get(foreignUrl);
  expect(foreignPdf.status()).toBe(404);

  await prisma.envelope.update({
    where: {
      id: document.id,
    },
    data: {
      status: DocumentStatus.CANCELLED,
    },
  });

  const cancelledPage = await page.goto(`${NEXT_PUBLIC_WEBAPP_URL()}/sign/${copy.token}/complete`);
  expect(cancelledPage?.status()).toBe(404);
  await expect(page.getByRole('link', { name: 'View lease', exact: true })).toHaveCount(0);
});
