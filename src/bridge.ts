import { active, ensure, openAt, validate, type Case, type Network, type Rules } from './city';
import bytes from '../target/wasm32-unknown-unknown/release/coolparcel_kernel.wasm';

export type Native = {
  reset: () => void;
  push: (n: number) => void;
  solve: (mode: number) => number;
  at: (i: number) => number;
};
export async function initialize(): Promise<Native> {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  return instance.exports as unknown as Native;
}
export type Summary = { covered: number; priority: number; seconds: number; exposure: number };
export type Path = { walk: number; sun: number; roads: number[] };
export type Pair = {
  assigned: number;
  base: number;
  inTime: boolean;
  best: Path | null;
  fast: Path | null;
  cool: Path | null;
};
export type Matrix = { now: Summary; before: Summary; pairs: Pair[][] };
export type Proposal = { mask: number; price: number; scores: Summary[] };
export type ScenarioRequest = { type: 'view' | 'plan'; serial: number; state: Case };
export type ScenarioResponse =
  | { type: 'view'; serial: number; data: Matrix }
  | { type: 'plan'; serial: number; data: Proposal[] }
  | { type: 'error'; serial: number; message: string };
const VERSION = 3;
export function words(input: Case): number[] {
  const { net: n, rules: r } = validate(input);
  return [
    VERSION,
    n.nodes.length,
    n.roads.length,
    n.areas.length,
    n.sites.length,
    r.walk,
    r.sun,
    r.weight,
    +r.prioritize,
    r.budget,
    r.limit,
    r.scene,
    r.selected,
    ...n.roads.flatMap((e) => [e.a, e.b, e.meters, e.shade, e.wait, e.open, +e.stairs]),
    ...n.areas.flatMap((b) => [b.people, b.node, +b.priority, +b.stepFree, b.speed]),
    ...n.sites.flatMap((s) => [s.node, s.capacity, s.price, s.open, +s.stepFree]),
  ];
}
const errors = [
  '',
  '消息长度有误',
  '超出内核支持的范围',
  '超出选址预算或数量限制',
  '达到计算上限，请缩小路网或降低步行上限',
  '分配结果校验失败',
  '未知操作',
];
function reader(wasm: Native, data: number[], mode: number) {
  wasm.reset();
  data.forEach((x) => wasm.push(x));
  const end = wasm.solve(mode);
  ensure(end > 0, errors[-end] || '计算失败');
  let i = 0;
  const next = () => {
    ensure(i < end, '内核消息过短');
    return wasm.at(i++);
  };
  ensure(next() === VERSION, '请更新到同一版本的计算内核');
  function sum(): Summary {
    return { covered: next(), priority: next(), seconds: next(), exposure: next() };
  }
  function path(): Path | null {
    const walk = next();
    if (walk < 0) return null;
    const sun = next(),
      count = next();
    ensure(count >= 0 && count <= 1150, '路径异常');
    return { walk, sun, roads: Array.from({ length: count }, next) };
  }
  return { next, sum, path, done: () => ensure(i === end, '内核消息长度不匹配') };
}

export function evaluate(wasm: Native, state: Case): Matrix {
  const { next, sum, path, done } = reader(wasm, words(state), 1);
  const now = sum(),
    before = sum();
  const pairs = state.net.areas.map(() =>
    state.net.sites.map(() => ({
      assigned: next(),
      base: next(),
      inTime: !!next(),
      best: path(),
      fast: path(),
      cool: path(),
    })),
  );
  done();
  const matrix = { now, before, pairs };
  audit(state, matrix, 'assigned');
  audit(state, matrix, 'base');
  return matrix;
}
export function optimize(wasm: Native, state: Case): Proposal[] {
  const { next, sum, done } = reader(wasm, words(state), 2);
  const count = next();
  ensure(count >= 1 && count <= 299, '组合数超限');
  const values = Array.from({ length: count }, () => ({
    mask: next(),
    price: next(),
    scores: [sum(), sum(), sum()],
  }));
  done();
  return values;
}

/** Trace every used route again outside the solver before rendering or exporting. */
export function verifyPath(n: Network, r: Rules, i: number, j: number, path: Path): void {
  const demand = n.areas[i],
    dest = n.sites[j];
  let node = demand.node,
    seconds = 0,
    sun = 0;
  for (const edge of path.roads) {
    const road = n.roads[edge];
    ensure(road && openAt(road.open, r.scene) && (!demand.stepFree || !road.stairs), '经过不可用路段');
    ensure(road.a === node || road.b === node, '路径不连续');
    node = road.a === node ? road.b : road.a;
    const step = Math.ceil((road.meters * 100) / demand.speed) + road.wait;
    seconds += step;
    sun += Math.ceil((step * (500 - road.shade * 4) * (r.scene === 1 ? 13 : 10)) / 5000);
  }
  ensure(dest.node === node && (!demand.stepFree || dest.stepFree), '到达点有误');
  ensure(
    seconds === path.walk && sun === path.sun && seconds <= r.walk && sun <= r.sun,
    '路径开销不一致',
  );
}
export function audit({ net: n, rules }: Case, result: Matrix, field: 'assigned' | 'base') {
  const r = field === 'base' ? { ...rules, selected: 0 } : rules;
  const used = n.sites.map(() => 0);
  let total = 0,
    priority = 0,
    seconds = 0,
    exposure = 0;
  result.pairs.forEach((list, i) => {
    let served = 0;
    list.forEach((pair, j) => {
      const count = pair[field];
      ensure(Number.isInteger(count) && count >= 0, '分配人数异常');
      if (!count) return;
      ensure(active(n.sites[j], r, j) && pair.best, '分配至不可用站点');
      verifyPath(n, r, i, j, pair.best);
      used[j] += count;
      served += count;
      seconds += count * pair.best.walk;
      exposure += count * pair.best.sun;
    });
    ensure(served <= n.areas[i].people, '分配超过需求');
    total += served;
    if (n.areas[i].priority) priority += served;
  });
  used.forEach((val, j) => ensure(val <= n.sites[j].capacity, '容量溢出'));
  const s = field === 'base' ? result.before : result.now;
  ensure(
    s.covered === total && s.priority === priority && s.seconds === seconds && s.exposure === exposure,
    '汇总校验失败',
  );
}
export function cause({ net: n, rules: r }: Case, m: Matrix, i: number) {
  if (m.pairs[i].reduce((v, p) => v + p.assigned, 0) >= n.areas[i].people) return '已满足';
  const possible = m.pairs[i].filter((_, j) => active(n.sites[j], r, j));
  if (!possible.length) return '无开放场馆';
  if (possible.some((p) => p.best)) return '可达点容量不足';
  if (possible.some((p) => p.inTime)) return '日晒超限';
  return '步行超时或通行受限';
}
export function measure(c: Case, result: Matrix) {
  const areas = c.net.areas.map((a, i) => {
    const served = result.pairs[i].reduce((v, p) => v + p.assigned, 0);
    return { served, rate: served / a.people, gap: a.people - served, reason: cause(c, result, i) };
  });
  const used = c.net.sites.map((_, j) => result.pairs.reduce((v, row) => v + row[j].assigned, 0));
  const total = c.net.areas.reduce((s, a) => s + a.people, 0);
  const priority = c.net.areas.reduce((s, a) => s + (a.priority ? a.people : 0), 0);
  return { areas, used, total, priority };
}
