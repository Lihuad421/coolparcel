import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estuary } from '../src/estuary';
import { pack, unpack, project, routes, csv, allocations, planSheet, itinerary } from '../src/exchange';
import { initialize, evaluate, optimize, words } from '../src/bridge';
import { distance, type Case, validate } from '../src/city';

const c = estuary();
const engine = await initialize();
test('the worked example in the guide is executable and preserves its diagnoses', async () => {
  const doc = await readFile(new URL('../docs/topology.md', import.meta.url), 'utf8');
  const small = unpack(doc.split('```json')[1].split('```')[0]);
  const noon = evaluate(engine, small);
  assert.equal(noon.now.covered, 15);
  assert.equal(noon.now.exposure, 15 * 66);
  small.rules.scene = 1;
  const hot = evaluate(engine, small);
  assert.equal(hot.now.covered, 0);
  assert.equal(hot.pairs[0][0].inTime, true);
  small.rules.scene = 2;
  const work = evaluate(engine, small);
  assert.equal(work.now.covered, 0);
  assert.equal(work.pairs[0][0].inTime, false);
});

test('round-trip is independent of feature order, even away from the equator', () => {
  const value = { ...c, net: { ...c.net, center: { lat: 43.1, lon: -86.32 }, synthetic: false } };
  const file = pack(value);
  file.features.reverse();
  const copy = unpack('\uFEFF' + JSON.stringify(file));
  assert.deepEqual(words(copy), words(value));
  assert.equal(copy.net.synthetic, false);
  assert.deepEqual(copy.net.center, value.net.center);
  assert(copy.net.nodes.every((p, i) => distance(p, c.net.nodes[i]) < 1e-6));
});
test('ignore foreign properties without forwarding them', () => {
  const file = pack(c);
  Object.assign(file.features[0].properties, { privateTag: 'do not copy' });
  Object.assign((file.coolparcel.rules = { ...c.rules }), { unknownOption: 2 });
  const copy = unpack(JSON.stringify(file));
  assert(!('privateTag' in copy.net.nodes[0]));
  assert(!('unknownOption' in copy.rules));
});
test('reject missing, duplicate and invalid references and malformed geographic data', () => {
  const f = pack(c);
  const invalid = (part: unknown) => assert.throws(() => unpack(JSON.stringify(part)));
  invalid(null);
  invalid({ type: 'FeatureCollection' });
  invalid({ ...f, features: [...f.features, f.features[0]] });
  invalid({ ...f, features: f.features.slice(1) });
  const first = f.features[0];
  invalid({ ...f, features: [{ ...first, properties: { layer: 'constructor' } }, ...f.features] });
  invalid({
    ...f,
    features: [
      { ...first, geometry: { type: 'Point', coordinates: [0, 0, 100] } },
      ...f.features.slice(1),
    ],
  });
  f.features[0].geometry.coordinates = [0, 1];
  invalid(f);
  assert.throws(() => unpack('x'.repeat(3 * 1024 * 1024 + 1)));
  assert.throws(() => unpack('['));
  assert.throws(() => project({ x: 100, y: 0 }, { lat: 0, lon: 180 }));
});
test('strict limits apply to untrusted fields including booleans and selection', () => {
  for (const change of [
    { walk: 1.1 },
    { prioritize: 1 },
    { selected: 1 },
    { limit: 4 },
    { sun: 0 },
    { budget: 1 },
  ]) {
    const input = { ...c, rules: { ...c.rules, ...change } } as Case;
    assert.throws(() => validate(input));
  }
  const other = structuredClone(c);
  other.net.roads[1].shade = 101;
  assert.throws(() => pack(other));
});
test('routes and allocation exports reconcile to the assigned head count', () => {
  const m = evaluate(engine, c);
  const lines = routes(c, m);
  assert.equal(
    lines.features.reduce((s, f) => s + (f.properties as { people: number }).people, 0),
    m.now.covered,
  );
  assert.equal(allocations(c, m).split('\r\n').length, 1 + lines.features.length + 3);
  assert.equal(planSheet(c, optimize(engine, c)).split('\r\n').length, 68);
  const path = m.pairs[8][10].best!;
  assert.equal(itinerary(c.net, c.net.areas[8].node, path).at(-1), c.net.sites[10].node);
});
test('a zero-length trip exports a point instead of an invalid one-vertex line', () => {
  const same = structuredClone(c);
  same.net.areas[0].node = c.net.sites[1].node;
  const result = routes(same, evaluate(engine, same));
  assert(result.features.some((f) => f.geometry.type === 'Point'));
});
test('spreadsheet cells quote formulas, separators and double quotes', () => {
  assert.equal(
    csv([['  =1+1', '＋x', '@X', 'x,"y"', '-2', -2]]),
    '\uFEFF"\'  =1+1","\'＋x","\'@X","x,""y""","\'-2","-2"',
  );
});
