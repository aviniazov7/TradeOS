import { describe, expect, it } from 'vitest';
import { safeRedirectPath } from './safeRedirect';

describe('safeRedirectPath', () => {
  it('keeps an in-app path with its query and hash', () => {
    expect(safeRedirectPath('/journal')).toBe('/journal');
    expect(safeRedirectPath('/redeem/ABC123')).toBe('/redeem/ABC123');
    expect(safeRedirectPath('/market?tab=polymarket#top')).toBe('/market?tab=polymarket#top');
  });

  it('falls back for a missing or non-path value', () => {
    expect(safeRedirectPath(null)).toBe('/');
    expect(safeRedirectPath(undefined)).toBe('/');
    expect(safeRedirectPath('')).toBe('/');
    expect(safeRedirectPath('journal')).toBe('/');
    expect(safeRedirectPath('https://evil.example')).toBe('/');
    expect(safeRedirectPath('javascript:alert(1)')).toBe('/');
  });

  it('rejects forms a browser reads as another origin', () => {
    // Each of these made history.replaceState throw a SecurityError in
    // Chromium (checked by hand), so the login page crashed.
    expect(safeRedirectPath('//evil.example')).toBe('/');
    expect(safeRedirectPath('/\\evil.example')).toBe('/');
    expect(safeRedirectPath('/\t/evil.example')).toBe('/');
    expect(safeRedirectPath('/\n/evil.example')).toBe('/');
    expect(safeRedirectPath('/\r/evil.example')).toBe('/');
    expect(safeRedirectPath('/\\/evil.example')).toBe('/');
  });

  it('keeps an encoded backslash as a literal path segment', () => {
    // %5C stays encoded in the path, so it cannot reach another origin.
    expect(safeRedirectPath('/%5Cevil.example')).toBe('/%5Cevil.example');
  });

  it('uses the given fallback', () => {
    expect(safeRedirectPath('//evil.example', '/home')).toBe('/home');
  });
});
