import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('firebase/auth', async (original) => ({
  ...(await original()),
  getAuth: () => ({ currentUser: { getIdToken: async () => 'token' } }),
}));

import { adminDeleteUser } from './pushService';

const USER = { id: 'plainUser0001' };

describe('adminDeleteUser', () => {
  const answer = (status, body) => { globalThis.fetch = vi.fn(async () => Response.json(body, { status })); };
  let real;
  beforeEach(() => { real = globalThis.fetch; });
  afterEach(() => { globalThis.fetch = real; });

  it('fails in words the admin can act on when the server did not finish', async () => {
    answer(502, { error: 'not_deleted' });
    await expect(adminDeleteUser(USER.id)).rejects.toThrow('המחיקה לא הושלמה והמשתמש עדיין ברשימה');
  });

  it('gives the result of the server', async () => {
    answer(200, { ok: true, docs: 3, authDeleted: false });
    await expect(adminDeleteUser(USER.id)).resolves.toEqual({ ok: true, docs: 3, authDeleted: false });
  });
});
