import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estuary } from '../src/estuary';
import { initialize, evaluate, measure, optimize, verifyPath, audit, words, cause } from '../src/bridge';
import {
  updateSite,
  updateRoad,
  setRules,
  price,
  propose,
  removeCandidate,
  toggle,
  budgetCount,
  updateArea,
} from '../src/city';
const engine = await initialize();
const c = estuary();
const result = evaluate(engine, c);

test('the demonstration district has a reproducible baseline', () => {
  const stats = measure(c, result);
  assert.deepEqual(
    [c.net.nodes.length, c.net.roads.length, c.net.areas.length, c.net.sites.length],
    [352, 684, 24, 17],
  );
  assert.equal(stats.total, 8157);
  assert.equal(stats.priority, 3451);
  assert.equal(result.before.covered, 7050);
  assert.deepEqual(result.now, { covered: 7404, priority: 2698, seconds: 2805953, exposure: 1696534 });
  assert.equal(
    stats.areas.reduce((s, a) => s + a.gap, 0),
    753,
  );
  assert.equal(
    stats.used.reduce((a, b) => a + b),
    result.now.covered,
  );
});
test('every returned alternative respects its endpoints, accessibility, time and exposure', () => {
  for (const scene of [0, 1, 2]) {
    const state = setRules(c, { scene });
    const matrix = evaluate(engine, state);
    matrix.pairs.forEach((row, i) =>
      row.forEach((p, j) => {
        for (const path of [p.best, p.fast, p.cool])
          if (path) verifyPath(c.net, state.rules, i, j, path);
        if (!p.best) return assert.equal(p.assigned, 0);
        assert(p.fast && p.cool && p.inTime);
        assert(p.fast.walk <= p.best.walk && p.cool.sun <= p.best.sun);
        for (const path of [p.fast, p.cool])
          assert(path.walk * 52 + path.sun * 48 >= p.best.walk * 52 + p.best.sun * 48);
      }),
    );
  }
});
test('all affordable portfolios agree with an independent call for each scenario', () => {
  const plans = optimize(engine, c);
  assert.equal(plans.length, 67);
  assert.equal(new Set(plans.map((p) => p.mask)).size, plans.length);
  assert.deepEqual(
    plans[0].scores.map((s) => s.covered),
    [7693, 7314, 7360],
  );
  assert.equal(plans[0].price, 84);
  let last = Infinity;
  for (const p of plans) {
    const least = Math.min(...p.scores.map((s) => s.covered));
    assert(least <= last);
    last = least;
    for (const [scene, score] of p.scores.entries()) {
      const current = setRules(c, { scene, selected: p.mask });
      assert.equal(p.price, price(c.net.sites, current.rules));
      assert.deepEqual(evaluate(engine, current).now, score);
    }
  }
});
test('disabling all expansion preserves the baseline', () => {
  const base = setRules(c, { selected: 0, budget: 0, limit: 0 });
  const ps = optimize(engine, base);
  assert.equal(ps.length, 1);
  assert.deepEqual(ps[0].scores[0], result.before);
  assert.deepEqual(evaluate(engine, base).now, result.before);
});
test('capacity, eligibility and time affect the uncovered diagnosis', () => {
  let closed = c;
  for (let j = 0; j < c.net.sites.length; j++) closed = updateSite(closed, j, { open: 0 });
  const empty = evaluate(engine, closed);
  assert.equal(empty.now.covered, 0);
  assert.equal(cause(closed, empty, 0), '无开放场馆');
  assert.equal(closed.rules.selected, 0);
  const noon = setRules(c, { sun: 30 });
  assert.equal(cause(noon, evaluate(engine, noon), 0), '日晒超限');
  const short = setRules(c, { walk: 60 });
  assert.equal(cause(short, evaluate(engine, short), 0), '步行超时或通行受限');
  const limited = updateSite(c, 1, { capacity: 1 });
  assert.equal(cause(limited, evaluate(engine, limited), 0), '可达点容量不足');
});
test('closing a used street invalidates its witness and leaves the original untouched', () => {
  const p = result.pairs[0][1].best!;
  const other = updateRoad(c, p.roads[0], { open: 6 });
  assert.throws(() => verifyPath(other.net, other.rules, 0, 1, p), /不可用/);
  verifyPath(c.net, c.rules, 0, 1, p);
  const next = evaluate(engine, other);
  assert(!next.pairs[0][1].best?.roads.includes(p.roads[0]));
});
test('the response audit catches corrupted aggregate and path data', () => {
  const bad = structuredClone(result);
  bad.now.exposure++;
  assert.throws(() => audit(c, bad, 'assigned'), /汇总/);
  bad.pairs[0][1].best!.roads[1] = 50;
  assert.throws(() => audit(c, bad, 'assigned'), /不连续/);
  assert.throws(() => audit(c, { ...result, before: bad.now }, 'base'));
});
test('native protocol refuses overflow, truncated input and bad operations, then recovers', () => {
  engine.reset();
  engine.push(3);
  assert.equal(engine.solve(1), -1);
  engine.reset();
  for (let i = 0; i < 32769; i++) engine.push(0);
  assert.equal(engine.solve(1), -1);
  assert.equal(engine.at(0), -1);
  engine.reset();
  words(c).forEach((x) => engine.push(x));
  assert.equal(engine.solve(0), -6);
  assert.deepEqual(evaluate(engine, c).now, result.now);
});
test('candidate removal shifts higher mask bits while preserving selections', () => {
  const smaller = removeCandidate(c, 8);
  assert.equal(smaller.rules.selected, (1 << 9) | (1 << 11));
  assert.equal(budgetCount(smaller.rules), 2);
  assert.deepEqual(evaluate(engine, smaller).now, result.now);
  const added = propose(smaller, 0);
  assert.equal(added.net.sites.length, 17);
  assert.equal(added.net.sites.at(-1)?.node, 0);
  assert.throws(() => propose(added, 0), /已有/);
  assert.throws(() => removeCandidate(added, 0));
  assert.throws(() => toggle(added, 0));
  assert.throws(() => toggle(added, 16), /预算/);
  assert.equal(updateSite(c, 10, { price: 0 }).rules.selected, 1 << 12);
  assert.throws(() => updateArea(c, 0, { speed: 0 }));
});
