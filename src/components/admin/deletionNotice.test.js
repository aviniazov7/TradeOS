import { describe, expect, it } from 'vitest';
import { deletionNotice } from './adminUtils';

const USER = { id: 'plainUser0001', email: 'dana@example.com' };

describe('deletionNotice', () => {
  it('says deleted for good, with the email that was deleted', () => {
    expect(deletionNotice(USER, { ok: true, authDeleted: true })).toEqual({ complete: true, text: 'המשתמש dana@example.com נמחק לצמיתות' });
  });

  it('says that the sign-in account stayed', () => {
    const notice = deletionNotice(USER, { ok: true, authDeleted: false });
    expect(notice.complete).toBe(false);
    expect(notice.text).toContain('חשבון הכניסה נשאר');
    expect(notice.text).not.toContain('לצמיתות');
  });

  it('names a user without an email by the id', () => {
    expect(deletionNotice({ id: 'plainUser0001' }, { authDeleted: true }).text).toContain('plainUser0001');
  });
});
