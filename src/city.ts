export type Point = { x: number; y: number };
export type Place = Point & { name?: string };
export const TYPES = ['book', 'school', 'gym', 'hall', 'market', 'gallery', 'park'] as const;
export type Kind = (typeof TYPES)[number];
export const KINDS: Record<Kind, string> = {
  book: '图书馆',
  school: '学校',
  gym: '体育馆',
  hall: '社区中心',
  market: '商业空间',
  gallery: '文化场馆',
  park: '公园驿站',
};
export type Road = {
  a: number;
  b: number;
  meters: number;
  shade: number;
  wait: number;
  open: number;
  stairs: boolean;
  type: 'street' | 'path' | 'avenue' | 'bridge';
  name: string;
};
export type Site = {
  node: number;
  name: string;
  kind: Kind;
  open: number;
  capacity: number;
  stepFree: boolean;
  price: number;
};
export type Area = {
  node: number;
  name: string;
  people: number;
  speed: number;
  priority: boolean;
  stepFree: boolean;
};
export type Geo = { lon: number; lat: number };
export type Network = {
  name: string;
  synthetic: boolean;
  center: Geo;
  nodes: Place[];
  roads: Road[];
  areas: Area[];
  sites: Site[];
};
export type Rules = {
  walk: number;
  sun: number;
  weight: number;
  prioritize: boolean;
  budget: number;
  limit: number;
  scene: number;
  selected: number;
};
export type Case = { net: Network; rules: Rules };
export type Pick = { kind: 'site' | 'area' | 'road'; id: number };
export type Alternative = 'best' | 'fast' | 'cool';
export const SCENARIOS = ['晴日午间', '强日晒', '桥梁检修'] as const;
export const HINTS = [
  '按路段遮阴率与过街等待估算',
  '每段日晒负担上调 30%',
  '按检修开关封路及暂停部分场馆开放',
];
export const selected = (r: Rules, j: number) => Boolean(r.selected & (1 << j));
export const active = (s: Site, r: Rules, j: number) =>
  Boolean(s.open & (1 << r.scene)) && (!s.price || selected(r, j));
export const openAt = (mask: number, scene: number) => Boolean(mask & (1 << scene));
export function price(sites: Site[], r: Rules) {
  return sites.reduce((sum, s, j) => sum + (selected(r, j) ? s.price : 0), 0);
}
export function count(n: number) {
  return n.toLocaleString('en-US');
}
export const budgetCount = (r: Rules) => r.selected.toString(2).split('1').length - 1;
export const percent = (num: number, denom: number) =>
  denom ? ((100 * num) / denom).toFixed(1) + '%' : '—';
export const duration = (seconds: number) =>
  seconds < 60 ? seconds + ' 秒' : (seconds / 60).toFixed(1) + ' 分';
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export const distance = (p: Point, q: Point) => Math.hypot(p.x - q.x, p.y - q.y);
export function ensure(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
export function integer(x: unknown, a: number, b: number, label: string): number {
  ensure(
    typeof x === 'number' && Number.isInteger(x) && x >= a && x <= b,
    `${label} 应为 ${a} 至 ${b} 的整数`,
  );
  return x;
}
export function text(s: unknown, label = '名称'): string {
  ensure(
    typeof s === 'string' && s.trim() && s.length <= 40 && !/[\u0000-\u001f]/.test(s),
    label + ' 需要 1 至 40 个字符',
  );
  return s;
}
const bool = (x: unknown) => ensure(typeof x === 'boolean', '请使用 true 或 false');
export function validate(state: Case): Case {
  const { net: n, rules: r } = state;
  text(n.name);
  bool(n.synthetic);
  ensure(
    Number.isFinite(n.center.lon) &&
      Math.abs(n.center.lon) <= 180 &&
      Number.isFinite(n.center.lat) &&
      Math.abs(n.center.lat) <= 80,
    '投影中心超出范围',
  );
  integer(n.nodes.length, 2, 1150, '路口数');
  integer(n.roads.length, 1, 3200, '路段数');
  integer(n.areas.length, 1, 64, '社区数');
  integer(n.sites.length, 1, 24, '场馆数');
  const ref = (id: number) => integer(id, 0, n.nodes.length - 1, '节点序号');
  for (const p of n.nodes) {
    ensure(
      Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= 50000 && Math.abs(p.y) <= 50000,
      '坐标超出本地投影范围',
    );
    if (p.name !== undefined) text(p.name);
  }
  for (const e of n.roads) {
    ref(e.a);
    ref(e.b);
    ensure(e.a !== e.b && distance(n.nodes[e.a], n.nodes[e.b]) > 0.2, '路段必须连接两个不同节点');
    ensure(['avenue', 'street', 'bridge', 'path'].includes(e.type), '未识别的道路类型');
    integer(e.meters, 1, 20000, '长度');
    integer(e.shade, 0, 100, '遮阴率');
    integer(e.wait, 0, 300, '等待时间');
    integer(e.open, 0, 7, '通行情景');
    bool(e.stairs);
    text(e.name);
  }
  for (const a of n.areas) {
    ref(a.node);
    text(a.name);
    integer(a.people, 1, 10000, '需求人数');
    integer(a.speed, 40, 220, '步速');
    bool(a.stepFree);
    bool(a.priority);
  }
  ensure(n.areas.reduce((sum, a) => sum + a.people, 0) <= 40000, '总需求上限 40,000 人');
  ensure(n.sites.filter((s) => s.price > 0).length <= 12, '最多 12 处候选点');
  integer(r.selected, 0, 2 ** n.sites.length - 1, '选址掩码');
  for (const [j, s] of n.sites.entries()) {
    ref(s.node);
    text(s.name);
    ensure(TYPES.includes(s.kind), '未知设施类型');
    integer(s.price, 0, 100, '建设点数');
    integer(s.capacity, 1, 40000, '容量');
    integer(s.open, 0, 7, '开放情景');
    bool(s.stepFree);
    ensure(!selected(r, j) || (s.price > 0 && s.open > 0), '请移除不合规的候选选择');
  }
  integer(r.walk, 60, 3600, '步行时间');
  integer(r.sun, 30, 3600, '日晒上限');
  integer(r.weight, 0, 100, '遮阴偏好');
  integer(r.limit, 0, 3, '新增点数');
  integer(r.budget, 0, 500, '建设预算');
  integer(r.scene, 0, 2, '情景');
  bool(r.prioritize);
  ensure(price(n.sites, r) <= r.budget, '预算不足，请先提高预算或移除已选场馆');
  ensure(budgetCount(r) <= r.limit, `最多可选 ${r.limit} 处新设施`);
  return state;
}
export function setRules(c: Case, change: Partial<Rules>) {
  return validate({ ...c, rules: { ...c.rules, ...change } });
}
export function toggle(c: Case, j: number) {
  integer(j, 0, c.net.sites.length - 1, '场馆');
  return setRules(c, { selected: c.rules.selected ^ (1 << j) });
}
export function updateSite(c: Case, i: number, change: Partial<Site>) {
  integer(i, 0, c.net.sites.length - 1, '场馆');
  const sites = c.net.sites.map((s, j) => (j === i ? { ...s, ...change } : s));
  const rules = { ...c.rules };
  if (!sites[i].open || !sites[i].price) rules.selected &= ~(1 << i);
  return validate({ rules, net: { ...c.net, sites } });
}
export function updateArea(c: Case, i: number, change: Partial<Area>) {
  integer(i, 0, c.net.areas.length - 1, '社区');
  return validate({
    ...c,
    net: { ...c.net, areas: c.net.areas.map((a, j) => (j === i ? { ...a, ...change } : a)) },
  });
}
export function updateRoad(c: Case, i: number, change: Partial<Road>) {
  integer(i, 0, c.net.roads.length - 1, '路段');
  return validate({
    ...c,
    net: { ...c.net, roads: c.net.roads.map((a, j) => (j === i ? { ...a, ...change } : a)) },
  });
}
export function propose(c: Case, node: number) {
  const net = c.net;
  ensure(!net.sites.some((s) => s.node === node), '这个路口已有场馆，请改选其他位置');
  const s: Site = {
    node,
    stepFree: true,
    name: '新建站点 ' + (net.sites.length + 1),
    open: 7,
    kind: 'hall',
    capacity: 320,
    price: 25,
  };
  return validate({ ...c, net: { ...net, sites: [...net.sites, s] } });
}
export function removeCandidate(c: Case, j: number) {
  ensure(c.net.sites[j]?.price, '只能删除候选点');
  const low = (1 << j) - 1,
    mask = c.rules.selected;
  return validate({
    net: { ...c.net, sites: c.net.sites.filter((_, i) => i !== j) },
    rules: { ...c.rules, selected: (mask & low) | ((mask >> (j + 1)) << j) },
  });
}
