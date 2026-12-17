import { readFile, stat } from 'node:fs/promises';
import { estuary } from '../src/estuary';
import { validate, setRules, SCENARIOS } from '../src/city';
import { initialize, evaluate, optimize, measure } from '../src/bridge';
import { unpack, pack, MAX_BYTES, allocations, routes, names, planSheet, worst } from '../src/exchange';

async function main(args: string[]) {
  const [source, mode = 'summary', ...extra] = args;
  const modes = ['project', 'summary', 'plans', 'routes', 'allocations', 'recommended'];
  if (!source || !modes.includes(mode) || extra.length) {
    console.error('Usage: node dist/plan.mjs (--demo | file.geojson) [' + modes.join('|') + ']');
    process.exitCode = 2;
    return;
  }
  const readProject = async () => {
    const info = await stat(source);
    if (!info.isFile() || info.size > MAX_BYTES) throw Error('Expected a regular project up to 3 MiB');
    return unpack(await readFile(source, 'utf8'));
  };
  const state = source === '--demo' ? estuary() : await readProject();
  validate(state);
  const out = (value: unknown) => process.stdout.write(JSON.stringify(value) + '\n');
  if (mode === 'project') {
    out(pack(state));
    return;
  }
  const wasm = await initialize();
  if (mode === 'allocations' || mode === 'routes') {
    const matrix = evaluate(wasm, state);
    if (mode === 'allocations') process.stdout.write(allocations(state, matrix) + '\r\n');
    else out(routes(state, matrix));
    return;
  }
  const portfolios = optimize(wasm, state);
  if (mode === 'plans') {
    process.stdout.write(planSheet(state, portfolios) + '\r\n');
    return;
  }
  if (mode === 'recommended') {
    out(pack(setRules(state, { selected: portfolios[0].mask })));
    return;
  }
  const current = evaluate(wasm, state),
    metrics = measure(state, current);
  const rank = portfolios.findIndex((p) => p.mask === state.rules.selected);
  const describe = (i: number) => {
    const p = portfolios[i];
    return { rank: i + 1, sites: names(state.net, p.mask), minCovered: worst(p), ...p };
  };
  out({
    district: state.net.name,
    synthetic: state.net.synthetic,
    scenarios: SCENARIOS,
    rules: state.rules,
    people: metrics.total,
    priority: metrics.priority,
    feasible: portfolios.length,
    selected: describe(rank),
    baseline: describe(portfolios.findIndex((p) => p.mask === 0)),
    recommended: describe(0),
  });
}
main(process.argv.slice(2)).catch((e) => {
  console.error(e instanceof Error ? e.message : 'Planning failed');
  process.exitCode = 2;
});
