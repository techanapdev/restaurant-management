import { describe, expect, it } from 'vitest';
import { isLinePictureUrl, profileFromVerifiedToken } from './index';

const ok = {
  iss: 'https://access.line.me',
  aud: '1234567890',
  exp: 2000,
  sub: 'U' + 'a'.repeat(32),
  name: 'คุณเอ',
  picture: 'https://profile.line-scdn.net/0habc',
};
const expect_ = { channelId: '1234567890', nowSeconds: 1000 };

describe('LINE login', () => {
  it('accepts a verified token for this channel', () => {
    expect(profileFromVerifiedToken(ok, expect_)).toEqual({ userId: ok.sub, name: 'คุณเอ', pictureUrl: ok.picture });
  });
  it('rejects another channel, issuer, expiry or user id', () => {
    expect(profileFromVerifiedToken({ ...ok, aud: '999' }, expect_)).toBeNull();
    expect(profileFromVerifiedToken({ ...ok, iss: 'https://evil' }, expect_)).toBeNull();
    expect(profileFromVerifiedToken({ ...ok, exp: 999 }, expect_)).toBeNull();
    expect(profileFromVerifiedToken({ ...ok, sub: 'x' }, expect_)).toBeNull();
    expect(profileFromVerifiedToken(null, expect_)).toBeNull();
  });
  it('drops pictures that are not on LINE\'s CDN', () => {
    expect(profileFromVerifiedToken({ ...ok, picture: 'https://evil.example/p.gif' }, expect_)?.pictureUrl).toBeNull();
    expect(isLinePictureUrl('https://line-scdn.net.evil.example/p')).toBe(false);
    expect(isLinePictureUrl('https://sprofile.line-scdn.net/0h1')).toBe(true);
  });
});
