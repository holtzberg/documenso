import { describe, expect, it } from 'vitest';

import { getBlueSignatureFont } from '../../constants/pdf';
import { capitalizeSignature } from './blue-signature';

describe('blue signature', () => {
  it('capitalizes initials without rewriting the rest of a name', () => {
    expect(capitalizeSignature('alexandra morgan')).toBe('Alexandra Morgan');
    expect(capitalizeSignature('élise anne-marie McDonald O’Neill')).toBe('Élise Anne-Marie McDonald O’Neill');
    expect(getBlueSignatureFont('Élise O’Neill')).toBe('Allura');
    expect(getBlueSignatureFont('李伟')).toContain('Noto Sans');
  });
});
