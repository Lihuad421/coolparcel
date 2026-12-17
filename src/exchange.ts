import {
  validate,
  ensure,
  integer,
  distance,
  SCENARIOS,
  type Case,
  type Geo,
  type Network,
  type Point,
  type Rules,
  type Road,
  type Area,
  type Site,
} from './city';
import type { Matrix, Path, Proposal } from './bridge';
import { cause } from './bridge';

export const MAX_BYTES = 3 * 1024 * 1024;
const LAT = (Math.PI * 6371008.8) / 180;
const lonScale = (geo: Geo) => LAT * Math.cos((geo.lat * Math.PI) / 180);
type Coord = [number, number];
export function project(p: Point, center: Geo): Coord {
  const longitude = center.lon + p.x / lonScale(center),
    latitude = center.lat - p.y / LAT;
  ensure(Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90, '路网超出了经纬度范围');
  return [longitude, latitude];
}
function unproject(value: unknown, center: Geo): Point {
  ensure(
    Array.isArray(value) &&
      value.length === 2 &&
      value.every(Number.isFinite) &&
      Math.abs(value[0]) <= 180 &&
      Math.abs(value[1]) <= 90,
    '请提供二维经纬度 [lon, lat]',
  );
  return { x: (value[0] - center.lon) * lonScale(center), y: (center.lat - value[1]) * LAT };
}
const feature = (
  p: object,
  g: { type: 'Point'; coordinates: Coord } | { type: 'LineString'; coordinates: Coord[] },
) => ({ type: 'Feature', properties: p, geometry: g });
export function pack(c: Case) {
  const { net: n, rules } = validate(c);
  const coords = n.nodes.map((p) => project(p, n.center));
  const point = (node: number) => ({ type: 'Point' as const, coordinates: coords[node] });
  return {
    type: 'FeatureCollection',
    coolparcel: { version: 1, name: n.name, synthetic: n.synthetic, center: n.center, rules },
    features: [
      ...n.nodes.map((p, id) => feature({ layer: 'node', id, name: p.name }, point(id))),
      ...n.roads.map((e, id) =>
        feature(
          { layer: 'road', id, ...e },
          { type: 'LineString', coordinates: [coords[e.a], coords[e.b]] },
        ),
      ),
      ...n.areas.map((a, id) => feature({ layer: 'area', id, ...a }, point(a.node))),
      ...n.sites.map((s, id) => feature({ layer: 'site', id, ...s }, point(s.node))),
    ],
  };
}
function object(x: unknown): Record<string, unknown> {
  ensure(!!x && typeof x === 'object' && !Array.isArray(x), '缺少 GeoJSON 对象');
  return x as Record<string, unknown>;
}
/** Copy only known fields. validate() checks every numeric, boolean and enum value. */
function subset<T extends object>(source: Record<string, unknown>, keys: (keyof T)[]): T {
  return Object.fromEntries(keys.map((key) => [key, source[String(key)]])) as T;
}
export function unpack(raw: string): Case {
  ensure(raw.length <= MAX_BYTES, '文件上限为 3 MiB');
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    throw Error('JSON 语法错误，请检查文件');
  }
  const doc = object(parsed);
  ensure(
    doc.type === 'FeatureCollection' && Array.isArray(doc.features),
    '需要 GeoJSON FeatureCollection',
  );
  ensure(doc.features.length <= 4438, '要素过多');
  const meta = object(doc.coolparcel);
  ensure(meta.version === 1, '需要 CoolParcel 版本 1 的拓扑信息');
  const center = subset<Geo>(object(meta.center), ['lon', 'lat']);
  ensure(Number.isFinite(center.lon) && Number.isFinite(center.lat), '投影中心无效');
  const rules = subset<Rules>(object(meta.rules), [
    'walk',
    'sun',
    'weight',
    'prioritize',
    'budget',
    'limit',
    'scene',
    'selected',
  ]);
  const net: Network = {
    name: meta.name as string,
    synthetic: meta.synthetic as boolean,
    center,
    nodes: [],
    roads: [],
    areas: [],
    sites: [],
  };
  const limits = { node: 1150, road: 3200, area: 64, site: 24 };
  type Layer = keyof typeof limits;
  const groups: Record<Layer, Array<{ p: Record<string, unknown>; g: Record<string, unknown> }>> = {
    node: [],
    road: [],
    area: [],
    site: [],
  };
  for (const value of doc.features) {
    const f = object(value),
      p = object(f.properties),
      g = object(f.geometry);
    ensure(
      f.type === 'Feature' && typeof p.layer === 'string' && Object.hasOwn(limits, p.layer),
      '存在未知图层或无效的要素',
    );
    const layer = p.layer as Layer;
    const i = integer(p.id, 0, limits[layer] - 1, layer + ' id');
    ensure(!groups[layer][i], layer + ' id 重复');
    groups[layer][i] = { p, g };
  }
  for (const group of Object.values(groups))
    ensure(Object.keys(group).length === group.length, '各图层的 id 必须从 0 开始连续编号');
  const pt = (g: Record<string, unknown>) => {
    ensure(g.type === 'Point', '路口、社区或场馆应为点');
    return unproject(g.coordinates, center);
  };
  for (const { p, g } of groups.node) {
    const coord = pt(g);
    net.nodes.push(p.name === undefined ? coord : { ...coord, name: p.name as string });
  }
  const check = (i: number, pos: Point) => {
    const point = net.nodes[integer(i, 0, net.nodes.length - 1, '路口引用')];
    ensure(distance(point, pos) <= 0.5, '要素与引用路口的位置偏差超过半米');
  };
  for (const { p, g } of groups.road) {
    const e = subset<Road>(p, ['a', 'b', 'meters', 'shade', 'wait', 'open', 'stairs', 'name', 'type']);
    const c = g.coordinates;
    ensure(
      g.type === 'LineString' && Array.isArray(c) && c.length === 2,
      '每个路段需要由两端点构成的 LineString',
    );
    check(e.a, unproject(c[0], center));
    check(e.b, unproject(c[1], center));
    net.roads.push(e);
  }
  for (const { p, g } of groups.area) {
    const a = subset<Area>(p, ['node', 'people', 'speed', 'name', 'priority', 'stepFree']);
    check(a.node, pt(g));
    net.areas.push(a);
  }
  for (const { p, g } of groups.site) {
    const s = subset<Site>(p, ['node', 'kind', 'name', 'price', 'open', 'capacity', 'stepFree']);
    check(s.node, pt(g));
    net.sites.push(s);
  }
  return validate({ net, rules });
}

export function itinerary(n: Network, start: number, path: Path): number[] {
  let node = start;
  return [
    start,
    ...path.roads.map((id) => {
      const e = n.roads[id];
      ensure(e.a === node || e.b === node, '路径不连续');
      node = e.a === node ? e.b : e.a;
      return node;
    }),
  ];
}
export function routes(c: Case, m: Matrix) {
  const { net: n, rules: r } = c;
  const features = m.pairs.flatMap((row, i) =>
    row.flatMap((p, j) => {
      if (!p.assigned || !p.best) return [];
      const a = n.areas[i],
        s = n.sites[j];
      const coordinates = itinerary(n, a.node, p.best).map((id) => project(n.nodes[id], n.center));
      return [
        feature(
          {
            scenario: SCENARIOS[r.scene],
            from: a.name,
            to: s.name,
            areaId: i,
            siteId: j,
            people: p.assigned,
            seconds: p.best.walk,
            exposure: p.best.sun,
            priority: a.priority,
          },
          coordinates.length === 1
            ? { type: 'Point', coordinates: coordinates[0] }
            : { type: 'LineString', coordinates },
        ),
      ];
    }),
  );
  return { type: 'FeatureCollection', synthetic: n.synthetic, features };
}
export function csv(rows: (string | number)[][]): string {
  function cell(v: string | number) {
    const body = typeof v === 'string' && /^\s*[+\-@=＝＋－＠]/u.test(v) ? "'" + v : String(v);
    return '"' + body.replaceAll('"', '""') + '"';
  }
  return '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
}
export function allocations(c: Case, m: Matrix) {
  const { net: n, rules: r } = c;
  const rows: (string | number)[][] = [
    [
      'scenario',
      'community',
      'site',
      'priority',
      'assigned',
      'unserved',
      'walk_seconds',
      'sun_index_seconds',
      'gap_reason',
      'synthetic',
    ],
  ];
  m.pairs.forEach((ps, i) => {
    const a = n.areas[i];
    let gap = a.people;
    const make = (
      site: string,
      assigned: number,
      missing: number,
      walk: number | string,
      sun: number | string,
      reason: string,
    ) =>
      rows.push([
        SCENARIOS[r.scene],
        a.name,
        site,
        +a.priority,
        assigned,
        missing,
        walk,
        sun,
        reason,
        +n.synthetic,
      ]);
    ps.forEach((p, j) => {
      if (p.assigned && p.best) {
        make(n.sites[j].name, p.assigned, 0, p.best.walk, p.best.sun, '');
        gap -= p.assigned;
      }
    });
    if (gap) make('', 0, gap, '', '', cause(c, m, i));
  });
  return csv(rows);
}
export function names(n: Network, mask: number) {
  return (
    n.sites
      .filter((_, j) => mask & (1 << j))
      .map((s) => s.name)
      .join('、') || '维持现状'
  );
}
export function worst(p: Proposal) {
  return Math.min(...p.scores.map((s) => s.covered));
}
export function planSheet({ net: n }: Case, plans: Proposal[]) {
  return csv([
    [
      'rank',
      'proposals',
      'mask',
      'cost',
      'min_covered',
      ...SCENARIOS,
      ...SCENARIOS.map((s) => s + '_priority'),
      'synthetic',
    ],
    ...plans.map((p, k) => [
      k + 1,
      names(n, p.mask),
      p.mask,
      p.price,
      worst(p),
      ...p.scores.map((s) => s.covered),
      ...p.scores.map((s) => s.priority),
      +n.synthetic,
    ]),
  ]);
}
