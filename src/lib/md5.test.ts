import { describe, expect, it } from 'vitest';
import { md5 } from './md5';

describe('md5', () => {
  it('vetores do RFC 1321', () => {
    expect(md5('')).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5('abc')).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5('12345678901234567890123456789012345678901234567890123456789012345678901234567890')).toBe('57edf4a22be3c955ac49da2e2107b67a');
  });
  it('UTF-8', () => expect(md5('São Paulo')).toBe('ea76c0ae9dd817eb448fd1b3db6253bb'));
});
