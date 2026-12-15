import { isBase64Image } from '@documenso/lib/constants/signatures';
import { capitalizeSignature } from '@documenso/lib/universal/field-renderer/blue-signature';
import { Button } from '@documenso/ui/primitives/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@documenso/ui/primitives/dialog';
import { SignaturePad } from '@documenso/ui/primitives/signature-pad';
import { Trans } from '@lingui/react/macro';
import { useState } from 'react';
import { createCallable } from 'react-call';

import { DocumentSigningDisclosure } from '../general/document-signing/document-signing-disclosure';

export type SignFieldSignatureDialogProps = {
  initialSignature?: string;
  blueInk?: boolean;
  fullName?: string;
  typedSignatureEnabled?: boolean;
  uploadSignatureEnabled?: boolean;
  drawSignatureEnabled?: boolean;
};

export const SignFieldSignatureDialog = createCallable<SignFieldSignatureDialogProps, string | null>(
  ({
    call,
    blueInk,
    fullName,
    typedSignatureEnabled,
    uploadSignatureEnabled,
    drawSignatureEnabled,
    initialSignature,
  }) => {
    const [localSignature, setLocalSignature] = useState(initialSignature);

    const signature =
      blueInk && localSignature && !isBase64Image(localSignature)
        ? capitalizeSignature(localSignature.trim())
        : localSignature;

    return (
      <Dialog open={true} onOpenChange={(value) => (!value ? call.end(null) : null)}>
        <DialogContent
          position="center"
          onOpenAutoFocus={(event) => {
            if (!(event.currentTarget instanceof HTMLElement)) {
              return;
            }

            event.preventDefault();
            event.currentTarget.focus({ preventScroll: true });
          }}
        >
          <div>
            <DialogHeader>
              <DialogTitle>{blueInk ? <Trans>Your signature</Trans> : <Trans>Sign Signature Field</Trans>}</DialogTitle>
            </DialogHeader>

            <SignaturePad
              blueInk={blueInk}
              fullName={fullName}
              value={localSignature ?? ''}
              onChange={({ value }) => setLocalSignature(value)}
              typedSignatureEnabled={typedSignatureEnabled}
              uploadSignatureEnabled={uploadSignatureEnabled}
              drawSignatureEnabled={drawSignatureEnabled}
            />
          </div>

          <DocumentSigningDisclosure />

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => call.end(null)}>
              <Trans>Cancel</Trans>
            </Button>

            <Button type="button" disabled={!signature} onClick={() => call.end(signature || null)}>
              <Trans>Sign</Trans>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  },
);
