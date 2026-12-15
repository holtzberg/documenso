import { getBlueSignatureFont } from '@documenso/lib/constants/pdf';
import { drawBlueSignature } from '@documenso/lib/universal/field-renderer/blue-signature';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useRef } from 'react';

import { cn } from '../../lib/utils';

export type SignaturePadTypeProps = {
  className?: string;
  blueInk?: boolean;
  value?: string;
  defaultValue?: string;
  onChange: (_value: string) => void;
};

export const SignaturePadType = ({ className, value, defaultValue, onChange, blueInk }: SignaturePadTypeProps) => {
  const { t } = useLingui();

  const $isDirty = useRef(false);

  useEffect(() => {
    if (!$isDirty.current && !value && defaultValue) {
      $isDirty.current = true;
      onChange(defaultValue);
    }
  }, [defaultValue, value, onChange]);

  const preview = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = preview.current;
    if (!blueInk || !canvas) {
      return;
    }
    const name = value ?? '';
    const paint = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        return;
      }
      canvas.width = Math.ceil(canvas.clientWidth * window.devicePixelRatio);
      canvas.height = Math.ceil(canvas.clientHeight * window.devicePixelRatio);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawBlueSignature(ctx, name, canvas.width, canvas.height);
    };
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    let active = true;
    void document.fonts
      .load(`100px ${getBlueSignatureFont(name)}`)
      .then(() => {
        if (active) {
          paint();
        }
      })
      .catch(() => undefined);
    paint();
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [blueInk, value]);

  return (
    <div className={cn('flex h-full w-full items-center justify-center', blueInk && 'flex-col gap-2 p-3', className)}>
      {blueInk && <canvas className="min-h-0 w-full flex-1" ref={preview} aria-label={t`Signature preview`} />}
      <input
        data-testid="signature-pad-type-input"
        placeholder={t`Type your signature`}
        aria-label={t`Type your signature`}
        className={
          blueInk
            ? 'h-10 w-full shrink-0 rounded-md border border-slate-300 bg-white px-3 text-center text-base text-slate-900 focus-visible:ring-2 focus-visible:ring-blue-600'
            : 'w-full bg-transparent px-4 text-center font-signature text-7xl text-foreground placeholder:text-4xl focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0'
        }
        value={value}
        onChange={(event) => {
          onChange(event.target.value.trimStart());
          $isDirty.current = true;
        }}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
      />
    </div>
  );
};
