import { getOptionalSession } from '@documenso/auth/server/lib/utils/get-session';
import { NEXT_PUBLIC_WEBAPP_URL } from '@documenso/lib/constants/app';
import { jobs } from '@documenso/lib/jobs/client';
import { loadRecipientBrandingByTeamId } from '@documenso/lib/server-only/branding/load-recipient-branding';
import { getDocumentAndSenderByToken } from '@documenso/lib/server-only/document/get-document-by-token';
import { isRecipientAuthorized } from '@documenso/lib/server-only/document/is-recipient-authorized';
import { signedCopyRateLimit } from '@documenso/lib/server-only/rate-limit/rate-limits';
import { extractDerivedDocumentEmailSettings } from '@documenso/lib/types/document-email';
import { extractRequestMetadata } from '@documenso/lib/universal/extract-request-metadata';
import { supportsInitialLeaseCopies } from '@documenso/lib/utils/abs-lease';
import { canRequestSignedCopy } from '@documenso/lib/utils/completion-audience';
import { getDocumentDataUrl, getEnvelopeItemPdfUrl } from '@documenso/lib/utils/envelope-download';
import { isRecipientEmailValidForSending } from '@documenso/lib/utils/recipients';
import { trpc } from '@documenso/trpc/react';
import { Button } from '@documenso/ui/primitives/button';
import { Trans } from '@lingui/react/macro';
import { DocumentStatus, RecipientRole, SigningStatus } from '@prisma/client';
import { CheckCircle2Icon, ClockIcon, DownloadIcon, EyeIcon, LoaderCircleIcon, MailIcon } from 'lucide-react';
import { Link, redirect, useFetcher } from 'react-router';
import { z } from 'zod';

import { EnvelopeDownloadDialog } from '~/components/dialogs/envelope-download-dialog';
import { DocumentSigningAuthPageView } from '~/components/general/document-signing/document-signing-auth-page';
import { RecipientBranding } from '~/components/general/recipient-branding';
import { useCspNonce } from '~/utils/nonce';

import type { Route } from './+types/complete';

const copyRequest = z
  .object({
    intent: z.literal('email-copy'),
  })
  .strict();

export async function action({ params, request }: Route.ActionArgs) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(NEXT_PUBLIC_WEBAPP_URL()).origin) {
    return 'unavailable' as const;
  }

  try {
    const input = copyRequest.safeParse(Object.fromEntries(await request.formData()));
    if (!input.success || !params.token) {
      return 'unavailable' as const;
    }

    const { user } = await getOptionalSession(request);
    const document = await getDocumentAndSenderByToken({ token: params.token, userId: user?.id });
    const [recipient] = document.recipients;

    if (
      !recipient ||
      !canRequestSignedCopy(document, document.envelopeId, recipient) ||
      !isRecipientEmailValidForSending(recipient) ||
      !extractDerivedDocumentEmailSettings(document.documentMeta).documentCompleted
    ) {
      return 'unavailable' as const;
    }

    const requestMetadata = extractRequestMetadata(request);
    const limit = await signedCopyRateLimit.check({
      ip: requestMetadata.ipAddress ?? 'unknown',
      identifier: String(recipient.id),
    });

    if (limit.isLimited) {
      return 'limited' as const;
    }

    await jobs.triggerJob({
      name: 'send.document.recipient.copy',
      payload: {
        envelopeId: document.envelopeId,
        recipientId: recipient.id,
        requestMetadata,
      },
    });

    return 'queued' as const;
  } catch {
    return 'unavailable' as const;
  }
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const { user } = await getOptionalSession(request);
  const { token } = params;

  const document = await getDocumentAndSenderByToken({ token, requireAccessAuth: false }).catch(() => null);
  const recipient = document?.recipients[0];

  if (
    !document ||
    !recipient ||
    document.deletedAt ||
    recipient.documentDeletedAt ||
    document.status === 'DRAFT' ||
    document.status === 'CANCELLED'
  ) {
    throw new Response('Not Found', { status: 404 });
  }

  const branding = await loadRecipientBrandingByTeamId({ teamId: document.teamId });
  const isDocumentAccessValid = await isRecipientAuthorized({
    type: 'ACCESS',
    documentAuthOptions: document.authOptions,
    recipient,
    userId: user?.id,
  });

  if (!isDocumentAccessValid) {
    return { isDocumentAccessValid: false, recipientEmail: recipient.email, branding } as const;
  }

  if (
    document.status === DocumentStatus.PENDING &&
    recipient.role === RecipientRole.SIGNER &&
    recipient.signingStatus !== SigningStatus.SIGNED
  ) {
    throw redirect(`/sign/${encodeURIComponent(token)}`);
  }

  const isOwner = user && document.userId === user.id;
  const folder = isOwner && document.folderId && document.team?.url;

  // Only return display data. Keep the PDF, signatures and other recipients off this page.
  return {
    isDocumentAccessValid: true as const,
    branding,
    token,
    title: document.title,
    envelopeId: document.envelopeId,
    items: document.envelopeItems.map(({ id, title, order, envelopeId }) => ({ id, title, order, envelopeId })),
    status: document.status,
    copyUrl:
      document.status === DocumentStatus.PENDING &&
      recipient.role === RecipientRole.CC &&
      supportsInitialLeaseCopies(document) &&
      document.envelopeItems.length === 1
        ? getDocumentDataUrl({
            token,
            envelopeId: document.envelopeId,
            envelopeItemId: document.envelopeItems[0].id,
            documentDataId: document.envelopeItems[0].documentDataId,
            version: 'initial',
          })
        : null,
    signer: recipient.role === RecipientRole.SIGNER && recipient.signingStatus === SigningStatus.SIGNED,
    emailEnabled:
      extractDerivedDocumentEmailSettings(document.documentMeta).documentCompleted &&
      isRecipientEmailValidForSending(recipient),
    returnToHomePath: user ? (folder ? `/t/${folder}/documents/f/${document.folderId}` : '/') : null,
  };
}

const CompletedSigningPage = ({ loaderData }: Route.ComponentProps) => {
  const cspNonce = useCspNonce();
  const fetcher = useFetcher<typeof action>();
  const { branding } = loaderData;
  const status = loaderData.isDocumentAccessValid ? loaderData.status : undefined;
  const token = loaderData.isDocumentAccessValid ? loaderData.token : undefined;
  const { data, isError } = trpc.envelope.signingStatus.useQuery(
    { token: token ?? '' },
    {
      enabled: status === DocumentStatus.PENDING,
      refetchInterval: (query) => {
        const current = query.state.data?.status;
        return current === 'COMPLETED' || current === 'REJECTED' ? false : 3000;
      },
    },
  );

  if (!loaderData.isDocumentAccessValid) {
    return (
      <>
        <RecipientBranding branding={branding} cspNonce={cspNonce} />
        <DocumentSigningAuthPageView email={loaderData.recipientEmail} />
      </>
    );
  }

  const { title, items, envelopeId, signer, emailEnabled, returnToHomePath } = loaderData;
  const current = status === DocumentStatus.PENDING ? (data?.status ?? status) : status;
  const complete = current === 'COMPLETED';
  const rejected = current === 'REJECTED';
  const pendingCopy = current === 'PENDING' && loaderData.copyUrl;
  const busy = fetcher.state !== 'idle';
  const firstItem = items[0];

  return (
    <>
      <RecipientBranding branding={branding} cspNonce={cspNonce} />
      <main className="mx-auto flex w-full max-w-xl flex-col items-center px-4 py-14 text-center sm:py-24">
        <section className="flex flex-col items-center" aria-live="polite">
          {complete ? (
            <CheckCircle2Icon className="size-12 text-documenso-700" aria-hidden="true" />
          ) : current === 'PROCESSING' ? (
            <LoaderCircleIcon className="size-10 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : (
            <ClockIcon className="size-10 text-muted-foreground" aria-hidden="true" />
          )}
          <h1 className="mt-5 font-semibold text-2xl tracking-tight sm:text-3xl">
            {rejected ? (
              <Trans>Document declined</Trans>
            ) : pendingCopy ? (
              <Trans>View-only lease copy</Trans>
            ) : signer ? (
              <Trans>Document Signed</Trans>
            ) : complete ? (
              <Trans>Your signed PDF is ready</Trans>
            ) : current === 'PROCESSING' ? (
              <Trans>Preparing your signed PDF</Trans>
            ) : (
              <Trans>Waiting for signatures</Trans>
            )}
          </h1>
          <p className="mt-3 max-w-full break-words font-medium">{title}</p>
          <p className="mt-2 text-muted-foreground text-sm leading-relaxed">
            {complete && <Trans>Everyone has signed. Please keep your private download link safe.</Trans>}
            {pendingCopy && (
              <Trans>No signature is needed from you. We’ll email you when the signed PDF is ready.</Trans>
            )}
            {!complete &&
              !pendingCopy &&
              !rejected &&
              (isError ? (
                <Trans>We could not check the latest status. Reopen your invitation to try again.</Trans>
              ) : current === 'PROCESSING' ? (
                <Trans>Preparing the final PDF. Your download will appear here automatically.</Trans>
              ) : (
                <Trans>The final PDF will be available here once everyone has signed.</Trans>
              ))}
          </p>
        </section>

        {pendingCopy && (
          <Button size="lg" asChild className="mt-7">
            <a href={pendingCopy} target="_blank" rel="noreferrer">
              <EyeIcon className="mr-2 size-4" aria-hidden="true" />
              <Trans>View lease</Trans>
            </a>
          </Button>
        )}

        {complete && firstItem && (
          <div className="mt-7 flex w-full flex-col justify-center gap-3 sm:flex-row">
            {items.length === 1 ? (
              <Button size="lg" asChild>
                <a
                  href={getEnvelopeItemPdfUrl({
                    type: 'download',
                    token: loaderData.token,
                    envelopeItem: firstItem,
                    version: 'signed',
                  })}
                  download
                  referrerPolicy="no-referrer"
                >
                  <DownloadIcon className="mr-2 size-4" aria-hidden="true" />
                  <Trans>Download signed PDF</Trans>
                </a>
              </Button>
            ) : (
              <EnvelopeDownloadDialog
                envelopeId={envelopeId}
                envelopeStatus={DocumentStatus.COMPLETED}
                envelopeItems={items}
                token={loaderData.token}
                trigger={
                  <Button type="button" size="lg">
                    <DownloadIcon className="mr-2 size-4" aria-hidden="true" />
                    <Trans>Download signed PDFs</Trans>
                  </Button>
                }
              />
            )}
            {signer && emailEnabled && (
              <fetcher.Form method="post" preventScrollReset>
                <input type="hidden" name="intent" value="email-copy" />
                <Button
                  type="submit"
                  variant="outline"
                  size="lg"
                  className="w-full"
                  disabled={busy || fetcher.data === 'queued'}
                >
                  <MailIcon className="mr-2 size-4" aria-hidden="true" />
                  <Trans>Email me a link</Trans>
                </Button>
              </fetcher.Form>
            )}
          </div>
        )}

        <p role="status" className="mt-4 text-muted-foreground text-sm">
          {busy && <Trans>Requesting your link…</Trans>}
          {!busy && fetcher.data === 'queued' && (
            <Trans>Link requested for the email address on your invitation.</Trans>
          )}
          {!busy && fetcher.data === 'limited' && (
            <Trans>Too many requests. Download your PDF here or try again in an hour.</Trans>
          )}
          {!busy && fetcher.data === 'unavailable' && (
            <Trans>We could not request an email. You can still download the signed PDF here.</Trans>
          )}
        </p>

        {returnToHomePath && (
          <Link to={returnToHomePath} className="mt-6 text-muted-foreground text-sm underline">
            <Trans>Go back home</Trans>
          </Link>
        )}
      </main>
    </>
  );
};

export default CompletedSigningPage;
