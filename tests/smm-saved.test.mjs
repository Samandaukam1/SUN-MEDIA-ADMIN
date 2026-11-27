import assert from 'node:assert/strict';
import test from 'node:test';

await import('./integration/hooks.mjs');
const { chunkLines, splitQuantity } = await import('../lib/neosmm/split.ts');
const { planExtra, takesQuantity, SPLITTABLE } = await import('../lib/neosmm/catalog.ts');
const { shortTarget, shortService, extraLabel } = await import('../lib/neosmm/labels.ts');

const svc = (type, min = 10, max = 1000) => ({ id: 7, name: 'X', category: 'Instagram', type, rate: '100', min, max, refill: false, cancel: false, dripfeed: false });

test('every plannable type can be split; subscription and unknown types cannot', () => {
  assert.deepEqual(SPLITTABLE, ['default', 'poll', 'hashtag', 'comments', 'usernames']);
  assert.equal(planExtra(svc('Default')).ok, true);
  assert.equal(planExtra(svc('Subscriptions')).ok, false);
  assert.equal(planExtra(svc('Weird Type')).ok, false);
});

test('poll: the answer is required, kept for every part and keys the saved service', () => {
  assert.equal(planExtra(svc('Poll'), {}).ok, false);
  const p = planExtra(svc('Poll'), { answerNumber: 2 });
  assert.equal(p.ok, true);
  assert.deepEqual(p.params, { answer_number: '2' });
  assert.equal(p.variant, 'a:2');
  assert.equal(takesQuantity(p.adapter), true);
});

test('hashtag: normalised with #', () => {
  const h = planExtra(svc('Hashtag Mentions'), { hashtag: 'Toshkent' });
  assert.equal(h.ok, true);
  assert.deepEqual(h.params, { hashtag: '#Toshkent' });
  assert.equal(h.variant, 'h:#toshkent');
});

test('comments: the list is the quantity and is shared out line by line, in order, once', () => {
  const list = Array.from({ length: 25 }, (_, i) => `izoh ${i + 1}`);
  const c = planExtra(svc('Custom Comments', 5, 10), { comments: list.join('\n') });
  assert.equal(c.ok, true);
  assert.equal(c.list.length, 25);
  assert.equal(takesQuantity(c.adapter), false);
  const split = splitQuantity({ total: 25, min: 5, max: 10, preferred: 10 });
  assert.equal(split.ok, true);
  const chunks = chunkLines(c.list, split.parts);
  assert.deepEqual(chunks.flat(), list);
  assert.deepEqual(chunks.map((x) => x.length), split.parts);
  assert.equal(chunkLines(list, [10, 10]), null);
});

test('"Birdaniga": the preferred size equal to the total gives one order (or the fewest when above max)', () => {
  assert.deepEqual(splitQuantity({ total: 800, min: 10, max: 1000, preferred: 800 }), { ok: true, parts: [800] });
  const big = splitQuantity({ total: 2500, min: 10, max: 1000, preferred: 2500 });
  assert.equal(big.ok, true);
  assert.equal(big.parts.length, 3);
  assert.equal(big.parts.reduce((a, b) => a + b, 0), 2500);
});

test('compact labels', () => {
  assert.equal(shortTarget('https://www.instagram.com/dentique.uz/'), '@dentique.uz');
  assert.equal(shortTarget('https://www.instagram.com/reel/DCx12abc/?igsh=xyz'), 'instagram.com/reel/DCx12abc');
  assert.equal(shortTarget('@brend'), '@brend');
  assert.equal(shortService('Instagram Views | Max 10M | Instant | Real'), 'Instagram Views · Max 10M');
  assert.equal(extraLabel({ answer_number: '3' }), 'javob 3');
  assert.equal(extraLabel({ comments: 'a\nb\n\nc' }), '3 ta izoh');
});
