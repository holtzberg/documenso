import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from '@cantoo/pdf-lib';

export const paperLimit = 4 * 1024 * 1024;

// Only accept a passive scan. Never run scripts, follow outbound actions, or open embedded files.
const disallowed = new Set([
  'JS',
  'JavaScript',
  'AA',
  'OpenAction',
  'Launch',
  'EmbeddedFiles',
  'EmbeddedFile',
  'EF',
  'Filespec',
  'RichMedia',
  'XFA',
  'SubmitForm',
  'ImportData',
  'GoToR',
  'URI',
  'Sound',
  'Movie',
]);

export const validPaperScan = async (bytes: Uint8Array) => {
  if (
    bytes.byteLength > paperLimit ||
    !Buffer.from(bytes.subarray(0, 5)).equals(Buffer.from('%PDF-')) ||
    !/%%EOF\s*$/.test(Buffer.from(bytes.subarray(-128)).toString('latin1'))
  ) {
    return false;
  }

  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true });
    if (pdf.isEncrypted || pdf.getPageCount() < 1 || pdf.getPageCount() > 60) {
      return false;
    }
    const visited = new Set<unknown>();
    const safe = (node: unknown, depth = 0): boolean => {
      if (depth > 64 || visited.size > 100000) {
        return false;
      }
      if (node instanceof PDFName) {
        return !disallowed.has(node.decodeText());
      }
      if (visited.has(node)) {
        return true;
      }
      visited.add(node);
      if (node instanceof PDFRawStream) {
        return safe(node.dict, depth + 1);
      }
      if (node instanceof PDFArray) {
        return node.asArray().every((value) => safe(value, depth + 1));
      }
      if (node instanceof PDFDict) {
        return node.entries().every(([key, value]) => safe(key, depth + 1) && safe(value, depth + 1));
      }
      return true;
    };
    return pdf.context.enumerateIndirectObjects().every(([, value]) => safe(value));
  } catch {
    return false;
  }
};
