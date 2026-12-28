// @vitest-environment happy-dom
// The admin page shows a user with the same picture the user sees in the
// profile: the uploaded one, then the one of the account, then initials.
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createRoot } from 'react-dom/client';
import { Avatar } from './AdminUi';
import { profilePicture } from './adminUtils';

const UPLOADED = 'data:image/webp;base64,AAAA';
const ACCOUNT = 'https://example.com/account.jpg';

beforeAll(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });

let root;
let host;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => { root.unmount(); });
  host.remove();
});
const show = (user) => act(async () => { root.render(<Avatar user={user} />); });

describe('profilePicture', () => {
  it('takes the uploaded picture before the one of the account', () => {
    expect(profilePicture({ avatarDataUrl: UPLOADED, photoURL: ACCOUNT })).toBe(UPLOADED);
  });

  it('takes the picture of the account when nothing was uploaded, or it was removed', () => {
    expect(profilePicture({ photoURL: ACCOUNT })).toBe(ACCOUNT);
    expect(profilePicture({ avatarDataUrl: '', photoURL: ACCOUNT })).toBe(ACCOUNT);
  });

  it('never loads an address, or an image that can hold code, from the uploaded field', () => {
    expect(profilePicture({ avatarDataUrl: 'https://example.com/track.png' })).toBe('');
    expect(profilePicture({ avatarDataUrl: 'data:image/svg+xml;base64,AAAA', photoURL: ACCOUNT })).toBe(ACCOUNT);
  });

  it('is empty for a user without a picture', () => {
    expect(profilePicture({ email: 'dana@example.com' })).toBe('');
    expect(profilePicture(null)).toBe('');
  });
});

describe('Avatar of the admin page', () => {
  it('shows the uploaded picture', async () => {
    await show({ id: 'user1', displayName: 'Dana Levi', avatarDataUrl: UPLOADED, photoURL: ACCOUNT });
    expect(host.querySelector('img').getAttribute('src')).toBe(UPLOADED);
  });

  it('shows initials when the picture does not load, and tries again when it changes', async () => {
    await show({ id: 'user1', displayName: 'Dana Levi', photoURL: ACCOUNT });
    await act(async () => { host.querySelector('img').dispatchEvent(new Event('error')); });
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toBe('DL');

    await show({ id: 'user1', displayName: 'Dana Levi', photoURL: `${ACCOUNT}?new` });
    expect(host.querySelector('img').getAttribute('src')).toBe(`${ACCOUNT}?new`);
  });
});
