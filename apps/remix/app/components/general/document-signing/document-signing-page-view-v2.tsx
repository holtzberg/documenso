import { useCurrentEnvelopeRender } from '@documenso/lib/client-only/providers/envelope-render-provider';
import { PDF_VIEWER_ERROR_MESSAGES } from '@documenso/lib/constants/pdf-viewer-i18n';
import { mapSecondaryIdToDocumentId } from '@documenso/lib/utils/envelope';
import { getEnvelopeItemPdfUrl } from '@documenso/lib/utils/envelope-download';
import { getRemainingFields } from '@documenso/lib/utils/signing-items';
import { cn } from '@documenso/ui/lib/utils';
import { Button } from '@documenso/ui/primitives/button';
import { Separator } from '@documenso/ui/primitives/separator';
import { Plural, Trans, useLingui } from '@lingui/react/macro';
import { EnvelopeType, RecipientRole } from '@prisma/client';
import { motion } from 'framer-motion';
import {
  ArrowLeftIcon,
  BanIcon,
  DownloadCloudIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PaperclipIcon,
  PenLineIcon,
  PrinterIcon,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { match } from 'ts-pattern';

import { EnvelopeDownloadDialog } from '~/components/dialogs/envelope-download-dialog';
import { SignFieldDropdownDialog } from '~/components/dialogs/sign-field-dropdown-dialog';
import { SignFieldEmailDialog } from '~/components/dialogs/sign-field-email-dialog';
import { SignFieldInitialsDialog } from '~/components/dialogs/sign-field-initials-dialog';
import { SignFieldNameDialog } from '~/components/dialogs/sign-field-name-dialog';
import { SignFieldNumberDialog } from '~/components/dialogs/sign-field-number-dialog';
import { SignFieldSignatureDialog } from '~/components/dialogs/sign-field-signature-dialog';
import { SignFieldTextDialog } from '~/components/dialogs/sign-field-text-dialog';
import { useEmbedSigningContext } from '~/components/embed/embed-signing-context';
import { EnvelopeSignerPageRenderer } from '~/components/general/envelope-signing/envelope-signer-page-renderer';
import { EnvelopeSigningFieldGroupProvider } from '~/components/general/envelope-signing/envelope-signing-field-group-provider';
import { EnvelopePdfViewer } from '~/components/general/pdf-viewer/envelope-pdf-viewer';
import { PublicLegalLinks } from '~/components/general/public-legal-links';
import { scrollToSigningField } from '~/utils/scroll-to-signing-field';

import { BrandingLogo } from '../branding-logo';
import { DocumentSigningAttachmentsPopover } from '../document-signing/document-signing-attachments-popover';
import { EnvelopeRendererFileSelector } from '../envelope-editor/envelope-file-selector';
import EnvelopeSignerForm from '../envelope-signing/envelope-signer-form';
import { EnvelopeSignerHeader } from '../envelope-signing/envelope-signer-header';
import { DocumentSigningMobileWidget } from './document-signing-mobile-widget';
import { DocumentSigningRejectDialog } from './document-signing-reject-dialog';
import { useRequiredEnvelopeSigningContext } from './envelope-signing-provider';

export const DocumentSigningPageViewV2 = () => {
  const { envelopeItems, currentEnvelopeItem } = useCurrentEnvelopeRender();

  const scrollableContainerRef = useRef<HTMLDivElement>(null);

  const {
    isDirectTemplate,
    envelope,
    recipient,
    recipientFields,
    recipientFieldsRemaining,
    requiredRecipientFields,
    selectedAssistantRecipientFields,
  } = useRequiredEnvelopeSigningContext();

  const {
    isEmbed = false,
    allowDocumentRejection = true,
    allowDownloadPDF = true,
    hidePoweredBy = true,
    onDocumentRejected,
  } = useEmbedSigningContext() || {};

  const { t } = useLingui();
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [returned, setReturned] = useState(false);

  const paperOption =
    !isEmbed &&
    !isDirectTemplate &&
    allowDownloadPDF &&
    envelope.paperSigning &&
    recipient.role === RecipientRole.SIGNER &&
    envelope.envelopeItems.length === 1;

  /**
   * The fields still to be filled in for the current recipient or selected assistant
   * recipient. Includes both optional and required fields.
   */
  const remainingFields = useMemo(() => {
    const fields = recipient.role === RecipientRole.ASSISTANT ? selectedAssistantRecipientFields : recipientFields;

    return getRemainingFields(fields);
  }, [recipient.role, recipientFields, selectedAssistantRecipientFields]);

  if (paperOption && (returned || envelope.paperReceived)) {
    return (
      <main className="mx-auto max-w-xl px-6 py-20 text-center">
        <h1 className="font-semibold text-2xl">
          <Trans>Paper copy received</Trans>
        </h1>
        <p className="mt-3 text-muted-foreground">
          <Trans>
            ABS Finance will review your signed pages. You don’t need to sign online. Keep the original for your
            records.
          </Trans>
        </p>
      </main>
    );
  }

  return (
    <div className="min-h-screen w-screen bg-gray-50 dark:bg-background">
      <SignFieldEmailDialog.Root />
      <SignFieldTextDialog.Root />
      <SignFieldNumberDialog.Root />
      <SignFieldNameDialog.Root />
      <SignFieldInitialsDialog.Root />
      <SignFieldDropdownDialog.Root />
      <SignFieldSignatureDialog.Root />

      <EnvelopeSignerHeader />

      {/* Main Content Area */}
      <div className="flex h-[calc(100vh-4rem)] w-screen">
        {/* Left Section - Step Navigation */}
        <div
          className={cn(
            'embed--DocumentWidgetContainer hidden flex-shrink-0 flex-col border-border border-r bg-background transition-[width] duration-300 lg:flex',
            isSidebarCollapsed ? 'w-12' : 'w-80',
          )}
        >
          {isSidebarCollapsed && (
            <div className="flex justify-center pt-4">
              <Button
                variant="ghost"
                className="h-7 w-7 p-0"
                aria-label={t`Expand sidebar`}
                onClick={() => setIsSidebarCollapsed(false)}
              >
                <PanelLeftOpenIcon className="h-4 w-4" />
              </Button>
            </div>
          )}

          <div className={cn('flex flex-1 flex-col overflow-hidden py-4', isSidebarCollapsed && 'invisible w-0')}>
            <div className="px-4">
              <h3 className="flex items-end justify-between font-semibold text-foreground text-sm">
                {match(recipient.role)
                  .with(RecipientRole.VIEWER, () => <Trans>View Document</Trans>)
                  .with(RecipientRole.SIGNER, () => <Trans>Sign Document</Trans>)
                  .with(RecipientRole.APPROVER, () => <Trans>Approve Document</Trans>)
                  .with(RecipientRole.ASSISTANT, () => <Trans>Assist Document</Trans>)
                  .otherwise(() => null)}

                <div className="ml-2 flex items-center gap-1">
                  <span className="rounded border bg-muted/50 px-2 py-0.5 text-muted-foreground text-xs">
                    <Plural
                      value={recipientFieldsRemaining.length}
                      one="1 Field Remaining"
                      other="# Fields Remaining"
                    />
                  </span>

                  <Button
                    variant="ghost"
                    className="h-7 w-7 p-0"
                    aria-label={t`Collapse sidebar`}
                    onClick={() => setIsSidebarCollapsed(true)}
                  >
                    <PanelLeftCloseIcon className="h-4 w-4" />
                  </Button>
                </div>
              </h3>

              <div className="relative my-4 h-[4px] rounded-md bg-muted">
                <motion.div
                  layout="size"
                  layoutId="document-flow-container-step"
                  className="absolute inset-y-0 left-0 bg-primary"
                  style={{
                    width: `${requiredRecipientFields.length === 0 ? 100 : 100 - (100 / requiredRecipientFields.length) * (recipientFieldsRemaining.length ?? 0)}%`,
                  }}
                />
              </div>

              <div className="embed--DocumentWidgetContent mt-6 space-y-3">
                <EnvelopeSignerForm />
              </div>
            </div>

            <Separator className="my-6" />

            {/* Quick Actions. */}
            {!isDirectTemplate && (
              <div className="embed--Actions space-y-3 px-4">
                <h4 className="font-semibold text-foreground text-sm">
                  <Trans>Actions</Trans>
                </h4>

                <DocumentSigningAttachmentsPopover
                  envelopeId={envelope.id}
                  token={recipient.token}
                  trigger={
                    <Button variant="ghost" size="sm" className="w-full justify-start">
                      <PaperclipIcon className="mr-2 h-4 w-4" />
                      <Trans>Attachments</Trans>
                    </Button>
                  }
                />

                {allowDownloadPDF && !paperOption && (
                  <EnvelopeDownloadDialog
                    envelopeId={envelope.id}
                    envelopeStatus={envelope.status}
                    envelopeItems={envelope.envelopeItems}
                    token={recipient.token}
                    trigger={
                      <Button variant="ghost" size="sm" className="w-full justify-start">
                        <DownloadCloudIcon className="mr-2 h-4 w-4" />
                        <Trans>Download PDF</Trans>
                      </Button>
                    }
                  />
                )}

                {envelope.type === EnvelopeType.DOCUMENT && allowDocumentRejection && (
                  <DocumentSigningRejectDialog
                    documentId={mapSecondaryIdToDocumentId(envelope.secondaryId)}
                    token={recipient.token}
                    onRejected={
                      onDocumentRejected &&
                      ((reason) =>
                        onDocumentRejected({
                          token: recipient.token,
                          documentId: mapSecondaryIdToDocumentId(envelope.secondaryId),
                          envelopeId: envelope.id,
                          recipientId: recipient.id,
                          reason,
                        }))
                    }
                    trigger={
                      <Button variant="ghost" size="sm" className="w-full justify-start hover:text-destructive">
                        <BanIcon className="mr-2 h-4 w-4" />
                        <Trans>Reject Document</Trans>
                      </Button>
                    }
                  />
                )}
              </div>
            )}

            <div className="embed--DocumentWidgetFooter mt-auto">
              {/* Footer of left sidebar. */}
              {!isEmbed && (
                <div className="px-4">
                  <Button asChild variant="ghost" className="w-full justify-start">
                    <Link to="/">
                      <ArrowLeftIcon className="mr-2 h-4 w-4" />
                      <Trans>Return</Trans>
                    </Link>
                  </Button>
                </div>
              )}

              {!isEmbed && <PublicLegalLinks className="mt-4 justify-start px-4 pt-4" />}
            </div>
          </div>
        </div>

        <div
          className="embed--DocumentContainer min-w-0 flex-1 overflow-x-auto overflow-y-auto"
          ref={scrollableContainerRef}
        >
          <div className="flex flex-col">
            {paperOption && <LeaseSigningOptions onReceived={() => setReturned(true)} />}

            {/* Horizontal envelope item selector */}
            {envelopeItems.length > 1 && (
              <EnvelopeRendererFileSelector fields={remainingFields} className="px-2 pt-4 pb-0 sm:px-4 sm:pb-1.5" />
            )}

            {/* Document View */}
            <div className="embed--DocumentViewer flex flex-col items-center justify-center p-2 sm:mt-4 sm:p-4">
              {currentEnvelopeItem ? (
                <EnvelopeSigningFieldGroupProvider>
                  <EnvelopePdfViewer
                    key={currentEnvelopeItem.id}
                    customPageRenderer={EnvelopeSignerPageRenderer}
                    scrollParentRef={scrollableContainerRef}
                    errorMessage={PDF_VIEWER_ERROR_MESSAGES.signing}
                    toolbar={['zoom']}
                    // Todo: Content - Decide how to manage zooming on mobile.
                    toolbarClassName="hidden lg:flex"
                  />
                </EnvelopeSigningFieldGroupProvider>
              ) : (
                <div className="flex flex-col items-center justify-center py-32">
                  <p className="text-foreground text-sm">
                    <Trans>No document selected</Trans>
                  </p>
                </div>
              )}

              {/* Mobile widget - Additional padding to allow users to scroll */}
              <div className="block pb-28 lg:hidden">
                <DocumentSigningMobileWidget />
              </div>

              {!hidePoweredBy && (
                <a
                  href="https://documenso.com"
                  target="_blank"
                  className="fixed right-0 bottom-0 z-40 hidden cursor-pointer rounded-tl bg-primary px-2 py-1 font-medium text-primary-foreground text-xs opacity-60 hover:opacity-100 lg:block"
                  rel="noopener"
                >
                  <span>
                    <Trans>Powered by</Trans>
                  </span>
                  <BrandingLogo className="ml-2 inline-block h-[14px]" />
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const LeaseSigningOptions = ({ onReceived }: { onReceived: () => void }) => {
  const { envelope, recipient, pendingRecipientSigningItems, setShowPendingFieldTooltip } =
    useRequiredEnvelopeSigningContext();
  const { currentEnvelopeItem, setCurrentEnvelopeItem } = useCurrentEnvelopeRender();
  const [showPaperInstructions, setShowPaperInstructions] = useState(false);
  const nextField = pendingRecipientSigningItems[0]?.primaryField;
  const original = getEnvelopeItemPdfUrl({
    type: 'download',
    token: recipient.token,
    envelopeItem: envelope.envelopeItems[0],
    version: 'original',
  });

  const startOnline = () => {
    if (!nextField) {
      return;
    }

    setShowPaperInstructions(false);
    setShowPendingFieldTooltip(true);
    scrollToSigningField({
      field: nextField,
      currentEnvelopeItemId: currentEnvelopeItem?.id,
      setCurrentEnvelopeItem,
    });
  };

  return (
    <section className="border-b bg-background px-4 py-4 sm:px-6">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <h2 className="font-semibold text-base">
          {nextField ? <Trans>How would you like to sign?</Trans> : <Trans>Ready to finish? Select Complete.</Trans>}
        </h2>
        <div className="flex flex-col gap-2 min-[400px]:flex-row">
          {nextField && (
            <Button type="button" className="h-11 flex-auto" onClick={startOnline}>
              <PenLineIcon className="mr-2 size-4" aria-hidden="true" />
              <Trans>Sign online</Trans>
            </Button>
          )}
          <Button asChild variant="outline" className="h-11 flex-auto">
            <a href={original} download referrerPolicy="no-referrer" onClick={() => setShowPaperInstructions(true)}>
              <PrinterIcon className="mr-2 size-4" aria-hidden="true" />
              <Trans>Download &amp; print</Trans>
            </a>
          </Button>
        </div>
      </div>
      <p role="status" className="mx-auto max-w-5xl text-muted-foreground text-sm leading-relaxed empty:hidden">
        {showPaperInstructions && (
          <span className="mt-3 block">
            <Trans>Fill in the blanks and sign and date each required page. Downloading leaves the request open.</Trans>
          </span>
        )}
      </p>
      {envelope.paperUpload && <PaperReturn token={recipient.token} onReceived={onReceived} />}
    </section>
  );
};

const PaperReturn = ({ token, onReceived }: { token: string; onReceived: () => void }) => {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const { t } = useLingui();
  const upload = async () => {
    if (!file || busy) {
      return;
    }
    setBusy(true);
    setIssue('');
    try {
      const response = await fetch('/abs-paper-return', {
        method: 'POST',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        headers: {
          'Content-Type': 'application/pdf',
          Authorization: `Bearer ${token}`,
        },
        body: file,
      });
      const { result } = await response.json();
      if (response.ok && result === 'received') {
        onReceived();
        return;
      }
      if (result === 'invalid') {
        setIssue(t`Use a scanned PDF of all pages up to 4 MB, without passwords or active content.`);
      } else if (result === 'limited') {
        setIssue(t`Please try again in an hour or contact ABS Finance.`);
      } else if (result === 'existing') {
        setIssue(t`A copy is already with Finance. Contact ABS if you need to replace it.`);
      } else {
        setIssue(t`Please reopen your invitation or contact ABS Finance.`);
      }
    } catch {
      setIssue(t`We couldn’t confirm receipt. Reopen your invitation to check before trying again.`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <details className="mx-auto mt-3 max-w-5xl text-sm">
      <summary className="cursor-pointer font-medium underline underline-offset-4">
        <Trans>Signed on paper? Upload your signed copy</Trans>
      </summary>
      <p className="my-2 text-muted-foreground">
        <Trans>
          Scan all pages into one PDF up to 4 MB. Uploading sends the copy to Finance for review and closes online
          signing.
        </Trans>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="file"
          className="max-w-full"
          aria-label={t`Signed lease PDF`}
          accept="application/pdf,.pdf"
          disabled={busy}
          onChange={(event) => {
            const selected = event.target.files?.[0] ?? null;
            const oversized = !!selected && selected.size > 4 * 1024 * 1024;
            setIssue(oversized ? t`Choose a PDF up to 4 MB.` : '');
            setFile(oversized ? null : selected);
          }}
        />
        <Button type="button" disabled={busy || !file} onClick={() => void upload()}>
          {busy ? <Trans>Uploading…</Trans> : <Trans>Upload for Finance review</Trans>}
        </Button>
      </div>
      {issue && (
        <p className="mt-2 text-destructive" role="alert">
          {issue}
        </p>
      )}
    </details>
  );
};
