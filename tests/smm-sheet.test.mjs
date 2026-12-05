import assert from 'node:assert/strict';
import test from 'node:test';

await import('./integration/hooks.mjs');
const { sheetStart, sheetFinal, sheetExpected, sheetDate, sheetSom, sheetCount, sheetType, sheetDone, orderRow, planRow, rowFingerprint, sumDec } = await import('../lib/neosmm/sheet.ts');

const order = (o = {}) => ({
  id: '11111111-1111-1111-1111-111111111111',
  state: 'accepted',
  item_name: 'Instagram Followers | Real | Refill 30D',
  item_category: 'Instagram Followers',
  target: 'https://www.instagram.com/sunmediauz/',
  quantity: 2000,
  estimate: '13305.90',
  charge: null,
  status: 'In progress',
  start_count: '1439',
  created_at: '2026-12-04T20:30:00Z', // 05.12 in Tashkent
  accepted_at: '2026-12-04T20:31:00Z',
  completed_at: null,
  ...o,
});

test('formats like the sheet: Tashkent dates, grouped counts, so‘m', () => {
  assert.equal(sheetDate('2026-12-04T20:30:00Z'), '05.12.2026');
  assert.equal(sheetDate(null), '');
  assert.equal(sheetCount('1439'), '1 439');
  assert.equal(sheetCount('439'), '439');
  assert.equal(sheetCount('n/a'), '');
  assert.equal(sheetSom('13245'), '13 300');
  assert.equal(sheetSom('13305.90'), '13 400');
  assert.equal(sheetSom('13300.00'), '13 300');
  assert.equal(sheetSom('75.0000'), '100');
  assert.equal(sheetSom('0'), '0');
  assert.equal(sheetSom(null), '');
  assert.equal(sumDec(['10.5', '0.25', '3']), '13.75');
});

test('SONI = count before the boost; a waiting order\'s 0 is not measured yet', () => {
  assert.equal(sheetStart({ start_count: '1439', status: 'In progress' }), '1 439');
  assert.equal(sheetStart({ start_count: '0', status: 'Pending' }), '');
  assert.equal(sheetStart({ start_count: '0', status: null }), '');
  assert.equal(sheetStart({ start_count: '0', status: 'In progress' }), '0');
  assert.equal(sheetStart({ start_count: '25', status: 'Pending' }), '25');
  assert.equal(sheetStart(undefined), '');
});

test('WAITING at the end = start count + delivered', () => {
  assert.equal(sheetFinal({ start_count: '1439', quantity: 2000, remains: '0' }), '3 439');
  assert.equal(sheetFinal({ start_count: '1439', quantity: 2000, remains: '150' }), '3 289');
  assert.equal(sheetFinal({ start_count: '1439', quantity: 2000, remains: '-12' }), '3 451');
  assert.equal(sheetFinal({ start_count: '0', quantity: 500, remains: '0' }), '500');
  assert.equal(sheetFinal({ start_count: '0', quantity: 500, remains: '500' }), '');
  assert.equal(sheetFinal({ start_count: null, quantity: 500, remains: '0' }), '');
});

test('WAITING while running = now + still to come ("15+"), re-checked part by part', () => {
  assert.equal(sheetExpected([{ start_count: '10', status: 'In progress', quantity: 5, remains: '5' }], 5), '15+');
  assert.equal(sheetExpected([{ start_count: '0', status: 'Pending', quantity: 5, remains: '0' }], 5), '');
  assert.equal(sheetExpected([], 2000), '');
  const parts = [
    { start_count: '2992', status: 'Completed', quantity: 100, remains: '0' },
    { start_count: '3150', status: 'In progress', quantity: 100, remains: '60' },
    { start_count: '0', status: 'Pending', quantity: 100, remains: '0' },
  ];
  assert.equal(sheetExpected(parts.slice(0, 1), 2000), '4 992+');
  // After part 1 the reel had 3150 (organic growth included): 3150 + (2000 − 100).
  assert.equal(sheetExpected(parts, 2000), '5 050+');
  // A partial part delivered less: only what came counts.
  assert.equal(sheetExpected([{ start_count: '100', status: 'Partial', quantity: 50, remains: '20' }, { start_count: '140', status: 'In progress', quantity: 50, remains: '50' }], 100), '210+');
});

test('type from the service name', () => {
  assert.equal(sheetType('Instagram Followers | Real'), 'Follower');
  assert.equal(sheetType('Instagram Reel Views | Max 10M'), 'Views');
  assert.equal(sheetType('Instagram Story Views'), 'Story Views');
  assert.equal(sheetType('Instagram Likes | Fast'), 'Likes');
  assert.equal(sheetType('Custom Comments'), 'Comments');
  assert.equal(sheetType('Instagram Reposts'), 'Repost');
  assert.equal(sheetType('Instagram Shares'), 'Shares');
  assert.equal(sheetType('Something', 'Instagram Saves'), 'Saves');
  assert.equal(sheetType('Unknown thing'), '');
});

test('COMPLATED only when final', () => {
  assert.equal(sheetDone(['In progress']), '');
  assert.equal(sheetDone(['Completed']), 'Completed');
  assert.equal(sheetDone(['Canceled']), 'Canceled');
  assert.equal(sheetDone(['Partial']), 'Partial');
  assert.equal(sheetDone(['Completed', 'Pending'], 'completed'), '');
  assert.equal(sheetDone(['Completed', 'Completed'], 'completed'), 'Completed');
  assert.equal(sheetDone(['Completed', 'Pending'], 'active'), '');
  assert.equal(sheetDone([], 'cancelled'), 'Canceled');
  assert.equal(sheetDone(['Completed'], 'cancelled'), 'Partial');
});

test('a plain order row', () => {
  const r = orderRow(order(), null);
  assert.deepEqual(
    { ...r, service: undefined },
    { key: 'o:11111111-1111-1111-1111-111111111111', date: '05.12.2026', active: '05.12.2026', until: '', type: 'Follower', start: '1 439', done: '', waiting: '3 439+', som: '13 400', url: 'https://www.instagram.com/sunmediauz/', username: 'sunmediauz', service: undefined },
  );
  const done = orderRow(order({ status: 'Completed', charge: '13300.00', remains: '0', completed_at: '2026-12-09T10:00:00Z' }), null);
  assert.equal(done.done, 'Completed');
  assert.equal(done.waiting, '3 439');
  assert.equal(done.until, '09.12.2026');
  assert.equal(done.som, '13 300');
  assert.notEqual(rowFingerprint(r), rowFingerprint(done));
});

test('a reel never names its profile; the profile card does', () => {
  const reel = order({ target: 'https://www.instagram.com/reel/DfpkuYVI9BH/?hvrq=x', item_name: 'Instagram Views' });
  assert.equal(orderRow(reel, null).username, '');
  assert.equal(orderRow(reel, 'sunmediauz').username, 'sunmediauz');
});

test('a plan is one row: total quantity, estimate until all charged, end = last part', () => {
  const plan = {
    id: '22222222-2222-2222-2222-222222222222',
    service_name: 'Instagram Followers',
    service_category: null,
    target: 'https://www.instagram.com/sunmediauz/',
    total_quantity: 2000,
    estimate: '13305.90',
    status: 'active',
    created_at: '2026-12-04T20:30:00Z',
    last_due_at: '2026-12-10T08:00:00Z',
  };
  const parts = [order({ id: 'a', quantity: 400, charge: '2661.18', status: 'Completed', start_count: '1439' }), order({ id: 'b', quantity: 400, created_at: '2026-12-06T08:00:00Z', start_count: '1840' })];
  const r = planRow(plan, parts, null);
  assert.equal(r.key, 'p:22222222-2222-2222-2222-222222222222');
  // Part b's measured start (1840) already holds part a's 400: 1840 + (2000 − 400).
  assert.equal(r.waiting, '3 440+');
  assert.equal(r.start, '1 439');
  assert.equal(r.until, '10.12.2026');
  assert.equal(r.som, '13 400');
  assert.equal(r.done, '');
  const finished = planRow({ ...plan, status: 'completed' }, parts.map((p, i) => ({ ...p, status: 'Completed', charge: '6650', remains: '0', start_count: ['1439', '1850'][i], completed_at: '2026-12-10T09:00:00Z' })), null);
  assert.equal(finished.done, 'Completed');
  assert.equal(finished.waiting, '2 250');
  assert.equal(finished.som, '13 300');
});
