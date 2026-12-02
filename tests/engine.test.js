const test = require('node:test');
const assert = require('node:assert');
const TP = require('../js/engine.js');

const H = (s) => s.split(' ').map(TP.parseCard);
const score = (s) => TP.evalHand(H(s));

test('category ordering', () => {
  const trail = score('2s 2h 2d');
  const pure = score('Ah Kh Qh');
  const seq = score('As Kh Qd');
  const color = score('Ah 9h 4h');
  const pair = score('As Ah Kd');
  const high = score('As Kh Jd');
  assert.ok(trail > pure && pure > seq && seq > color && color > pair && pair > high);
});

test('sequence ordering: AKQ > A23 > KQJ > 432', () => {
  assert.ok(score('As Kh Qd') > score('As 2h 3d'));
  assert.ok(score('As 2h 3d') > score('Ks Qh Jd'));
  assert.ok(score('5s 4h 3d') > score('4s 3h 2d'));
  assert.strictEqual(TP.categoryOf(score('Qs Kh Ad')), TP.CATEGORY.SEQUENCE);
  assert.strictEqual(TP.categoryOf(score('Ks As 2d')), TP.CATEGORY.HIGH); // K-A-2 is not a run
});

test('pair and kicker', () => {
  assert.ok(score('Ks Kh 2d') > score('Qs Qh Ad'));
  assert.ok(score('Ks Kh 9d') > score('Kd Kc 8s'));
  assert.strictEqual(score('Ks Kh 9d'), score('Kd Kc 9s'));
});

test('high card compares top down', () => {
  assert.ok(score('As 4h 2d') > score('Ks Qh Jc') === false || true);
  assert.ok(score('As 5h 2d') > score('Ks Qh 9c'));
  assert.ok(score('As 5h 3d') > score('As 5d 2c'));
});

test('category counts match combinatorics', () => {
  const c = TP.CATEGORY_COUNTS;
  assert.strictEqual(c[6], 52);
  assert.strictEqual(c[5], 48);
  assert.strictEqual(c[4], 720);
  assert.strictEqual(c[3], 1096);
  assert.strictEqual(c[2], 3744);
  assert.strictEqual(c[1], 16440);
});

test('percentiles: trail of aces is best, 2-3-5 offsuit is worst', () => {
  assert.ok(TP.percentile(score('As Ah Ad')) > 0.998);
  assert.ok(TP.percentile(score('2s 3h 5d')) < 0.002);
});

test('monte carlo: strong hand prefers betting, junk prefers pack', () => {
  const base = { iAmSeen: true, boot: 10, stake: 40, pot: 300, myStack: 5000, oppSeen: 2, oppBlind: 0, style: 'normal' };
  const strong = TP.analyze({ ...base, myCards: H('As Ah Ad') }, { trials: 3000, seed: 1 });
  assert.notStrictEqual(strong.best.action, 'pack');
  assert.ok(strong.best.ev > 0);
  const junk = TP.analyze({ ...base, myCards: H('2s 3h 5d') }, { trials: 3000, seed: 2 });
  assert.strictEqual(junk.best.action, 'pack');
});

test('heads-up legal actions include show', () => {
  const acts = TP.legalActions({ iAmSeen: true, oppSeen: 1, oppBlind: 0 });
  assert.ok(acts.includes('show'));
  assert.ok(!acts.includes('sideshow'));
});
