import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estuary } from '../src/estuary';
import { distance } from '../src/city';
import {
  bounds,
  fit,
  screen,
  local,
  nearest,
  closestRoad,
  overlaps,
  hasBasemap,
  demand,
} from '../src/cartography';
import { evaluate, initialize } from '../src/bridge';

test('zoomed viewport preserves distances and round-trips the anchored location', () => {
  const c = estuary(),
    bb = bounds(c.net.nodes);
  for (const [width, height] of [
    [320, 410],
    [1090, 710],
    [2400, 1800],
  ]) {
    const v = { width, height, ...fit(bb, width, height) };
    for (const p of c.net.nodes) {
      const pixel = screen(v, p);
      assert(pixel.x >= 0 && pixel.x <= width && pixel.y >= 0 && pixel.y <= height);
      assert(distance(local(v, pixel), p) < 1e-8);
    }
  }
});
test('hit testing uses point-to-segment distance and clamped endpoints', () => {
  const n = estuary().net;
  const a = n.nodes[0],
    b = n.nodes[1];
  const q = { x: a.x + (b.x - a.x) * 0.7, y: a.y + (b.y - a.y) * 0.7 };
  assert.equal(nearest(n.nodes, q).index, 1);
  assert.equal(closestRoad(n, q).index, 0);
  assert(closestRoad(n, q).dist < 1e-9);
  assert(closestRoad(n, { x: a.x - 300, y: a.y }).dist > 299);
});
test('decorative blocks never draw under a custom graph', () => {
  const n = estuary().net;
  assert(hasBasemap(n));
  assert(!hasBasemap({ ...n, synthetic: false }));
  n.nodes[15].x += 1;
  assert(!hasBasemap(n));
});
test('label collisions are symmetric in both dimensions', () => {
  const a = { x: 10, y: 20, rx: 7, ry: 12 },
    b = { x: 0, y: 20, rx: 4, ry: 3 };
  assert(overlaps(a, b) && overlaps(b, a));
  assert(!overlaps(a, { ...b, y: 40 }));
});
test('the flow layer conserves total person-links', async () => {
  const c = estuary();
  const m = evaluate(await initialize(), c);
  assert.equal(
    demand(m, c.net).reduce((s, val) => s + val, 0),
    m.pairs.flat().reduce((s, p) => s + (p.best?.roads.length ?? 0) * p.assigned, 0),
  );
});
