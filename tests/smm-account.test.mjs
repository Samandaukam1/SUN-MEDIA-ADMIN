import assert from 'node:assert/strict';
import test from 'node:test';

await import('./integration/hooks.mjs');
const { instagramHandle } = await import('../lib/neosmm/targets.ts');

test('a new account in the order form: any usual way of writing it, never a post or a reserved path', () => {
  assert.equal(instagramHandle('@Wedrinkuz'), 'wedrinkuz');
  assert.equal(instagramHandle('wedrinkuz'), 'wedrinkuz');
  assert.equal(instagramHandle(' instagram.com/wedrinkuz '), 'wedrinkuz');
  assert.equal(instagramHandle('www.instagram.com/dentique.uz/'), 'dentique.uz');
  assert.equal(instagramHandle('https://www.instagram.com/25drive_/?hl=en'), '25drive_');
  assert.equal(instagramHandle('https://www.instagram.com/reel/DgLCd8hRf9Q/'), null);
  assert.equal(instagramHandle('explore'), null);
  assert.equal(instagramHandle('reel'), null);
  assert.equal(instagramHandle(''), null);
  assert.equal(instagramHandle('bad name'), null);
  assert.equal(instagramHandle('a'.repeat(31)), null);
  assert.equal(instagramHandle('https://t.me/x'), null);
  for (const other of ['t.me/x', 'tiktok.com/@wedrink', 'facebook.com/wedrink', 'youtube.com/watch?v=abc', '//evil.com/x', 'instagram.com', 'www.instagram.com/', 'tiktok.com'])
    assert.equal(instagramHandle(other), null, other);
});
