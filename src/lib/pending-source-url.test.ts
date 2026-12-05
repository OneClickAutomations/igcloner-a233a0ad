import { describe, expect, it } from 'vitest';
import { isCarryableSourceUrl } from './pending-source-url';

describe('homepage link carried through sign-up', () => {
  it('carries Instagram and Facebook links', () => {
    expect(isCarryableSourceUrl('https://www.instagram.com/reel/abc123/')).toBe(true);
    expect(isCarryableSourceUrl('https://fb.watch/xyz/')).toBe(true);
  });
  it('never carries other sites or in-app paths', () => {
    expect(isCarryableSourceUrl('https://www.tiktok.com/@a/video/1')).toBe(false);
    expect(isCarryableSourceUrl('/auth?mode=signin&x=instagram.com')).toBe(false);
  });
});
