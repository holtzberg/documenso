import { getBlueSignatureFont } from '../../constants/pdf';
import { SIGNATURE_BLUE } from '../../constants/signatures';

export const capitalizeSignature = (name: string) =>
  name
    .normalize('NFC')
    .replace(/(^|[\s-])(\p{L})/gu, (_, separator: string, first: string) => separator + first.toUpperCase());

// Measure actual ink including swashes, accents and descenders at a reference size.
// Use the same layout for the pad, the signed field and the PDF overlay.
export const drawBlueSignature = (ctx: CanvasRenderingContext2D, name: string, width: number, height: number) => {
  const text = capitalizeSignature(name.trim());
  if (!text || width <= 0 || height <= 0) {
    return;
  }

  const family = getBlueSignatureFont(text);
  const pieces = family === 'Allura' ? text.split(/((?:^|(?<=[\s-]))\p{L})/gu) : [text];
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.fillStyle = SIGNATURE_BLUE;
  ctx.strokeStyle = SIGNATURE_BLUE;
  let x = 0;
  let left = 0;
  let right = 0;
  let top = 0;
  let bottom = 0;
  const runs = pieces.map((piece, index) => {
    const size = index % 2 === 1 ? 117 : 100;
    const font = `${size}px ${family}`;
    ctx.font = font;
    const metrics = ctx.measureText(piece);
    const run = { piece, x, font, size };
    left = Math.min(left, x - metrics.actualBoundingBoxLeft);
    right = Math.max(right, x + metrics.actualBoundingBoxRight);
    top = Math.max(top, metrics.actualBoundingBoxAscent);
    bottom = Math.max(bottom, metrics.actualBoundingBoxDescent);
    x += metrics.width;
    return run;
  });

  const scale = Math.min(
    (width * 0.96) / Math.max(1, right - left + 3),
    (height * 0.94) / Math.max(1, top + bottom + 3),
  );
  ctx.translate(width / 2, height / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(right + left) / 2, (top - bottom) / 2);
  for (const run of runs) {
    if (!run.piece) {
      continue;
    }
    ctx.font = run.font;
    ctx.lineWidth = run.size * 0.023;
    ctx.strokeText(run.piece, run.x, 0);
    ctx.fillText(run.piece, run.x, 0);
  }
  ctx.restore();
};
