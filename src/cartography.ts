import { COLS, ROWS, grid, at, bank, stream, boroughs, parks, lawns, H, W } from './estuary';
import { distance, openAt, type Network, type Point, type Rules } from './city';
import type { Matrix } from './bridge';
import { itinerary } from './exchange';

export type View = { width: number; height: number; k: number; cx: number; cy: number };
export type Layer = 'coverage' | 'shade' | 'flow';
export type Mode = 'explore' | 'road' | 'new';
export type Bbox = { minX: number; minY: number; maxX: number; maxY: number };
export type Paths = { active: number[]; other: number[][] };
export function bounds(nodes: Point[]): Bbox {
  const xs = nodes.map((p) => p.x),
    ys = nodes.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
export function fit(box: Bbox, width: number, height: number) {
  const { minX, minY, maxX, maxY } = box;
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    k: Math.min(
      Math.max(120, width - 76) / Math.max(maxX - minX, 20),
      Math.max(140, height - 134) / Math.max(maxY - minY, 20),
    ),
  };
}
export const screen = (v: View, p: Point) => ({
  x: (p.x - v.cx) * v.k + v.width / 2,
  y: (p.y - v.cy) * v.k + v.height / 2,
});
export const local = (v: View, p: Point) => ({
  x: v.cx + (p.x - v.width / 2) / v.k,
  y: v.cy + (p.y - v.height / 2) / v.k,
});
export function nearest(nodes: Point[], p: Point) {
  let best = Infinity,
    index = 0;
  nodes.forEach((q, j) => {
    const d = distance(p, q);
    if (d < best) {
      index = j;
      best = d;
    }
  });
  return { index, dist: best };
}
export function closestRoad(n: Network, p: Point) {
  let best = Infinity,
    index = 0;
  n.roads.forEach((r, i) => {
    const a = n.nodes[r.a],
      b = n.nodes[r.b],
      dx = b.x - a.x,
      dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
    const d = distance(p, { x: a.x + t * dx, y: a.y + t * dy });
    if (d < best) {
      best = d;
      index = i;
    }
  });
  return { index, dist: best };
}
export function hasBasemap(n: Network) {
  return (
    n.synthetic &&
    n.nodes.length === ROWS * COLS &&
    n.nodes.every((p, i) => distance(p, grid(i % COLS, Math.floor(i / COLS))) < 0.01)
  );
}
type Context = CanvasRenderingContext2D;
const point = (p: Point) => [p.x, p.y] as const;
function polyline(c: Context, pts: Point[], close = false) {
  c.beginPath();
  c.moveTo(...point(pts[0]));
  for (let j = 1; j < pts.length; j++) c.lineTo(...point(pts[j]));
  if (close) c.closePath();
}
function stroke(c: Context, color: string, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function polygon(c: Context, pts: Point[], fill: string) {
  polyline(c, pts, true);
  c.fillStyle = fill;
  c.fill();
}
function dot(c: Context, p: Point, radius: number, fill: string) {
  c.beginPath();
  c.arc(p.x, p.y, radius, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}
function text(
  c: Context,
  v: View,
  p: Point,
  name: string,
  size: number,
  color: string,
  angle = 0,
  bg = '#fffdfaee',
  bold = 550,
) {
  c.save();
  c.translate(...point(p));
  c.rotate(angle);
  c.scale(1 / v.k, 1 / v.k);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `${bold} ${size}px "DM Sans","Microsoft YaHei",sans-serif`;
  c.strokeStyle = bg;
  c.lineWidth = 3;
  c.strokeText(name, 0, 0);
  c.fillStyle = color;
  c.fillText(name, 0, 0);
  c.restore();
}
function interpolate(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
function block(u: number, v: number) {
  const a = grid(u, v),
    b = grid(u + 1, v),
    c = grid(u + 1, v + 1),
    d = grid(u, v + 1);
  return (s: number, t: number) => interpolate(interpolate(a, b, s), interpolate(d, c, s), t);
}
function address(u: number, v: number) {
  return block(Math.floor(u), Math.floor(v))(u % 1, v % 1);
}
function square(fn: ReturnType<typeof block>, x: number, y: number, w: number, h: number) {
  return [fn(x, y), fn(x + w, y), fn(x + w, y + h), fn(x, y + h)];
}
function random(seed: number) {
  let value = seed;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}
function tree(c: Context, p: Point, r: number, tone: number) {
  dot(c, { ...p, y: p.y + r * 0.32 }, r, '#91b58b77');
  dot(c, p, r, ['#b2d897', '#b6d89d', '#acd398', '#c5e2a8'][tone % 4]);
}
const structures = ['#e3e1d6', '#e9e6dd', '#e1e1d6', '#e5e3d9', '#dfdfd4', '#ede9df'];

/** Build the decorative city only once. All routing uses the explicit network. */
export function cityTexture() {
  const tile = document.createElement('canvas');
  const border = 140,
    ratio = 1.35;
  tile.width = Math.ceil((W + 2 * border) * ratio);
  tile.height = Math.ceil((H + 2 * border) * ratio);
  const c = tile.getContext('2d')!;
  c.scale(ratio, ratio);
  c.translate(border, border);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.fillStyle = '#f3f0e6';
  c.fillRect(-border, -border, W + 2 * border, H + 2 * border);
  for (let v = -1; v < ROWS; v++)
    for (let u = -1; u < COLS; u++) {
      if (u === 10) continue;
      const pt = block(u, v),
        rand = random(1203 + at(u, v) * 425791);
      const park = lawns.has(u + ',' + v);
      if (park) {
        polygon(c, square(pt, 0, 0, 1, 1), '#d0e9b6');
        polyline(c, [pt(0, 0.7), pt(0.47, 0.32), pt(0.9, 0.5), pt(1, 0.95)]);
        stroke(c, '#f5f6df', 5);
        if ((u + v) % 4 === 0) {
          polygon(
            c,
            [
              pt(0.13, 0.15),
              pt(0.46, 0.19),
              pt(0.62, 0.38),
              pt(0.57, 0.67),
              pt(0.2, 0.71),
              pt(0.1, 0.55),
            ],
            '#a7d9d7',
          );
          stroke(c, '#f4f6d7', 4);
        }
        for (let k = 0; k < 14; k++)
          tree(c, pt(0.06 + 0.88 * rand(), 0.08 + 0.84 * rand()), 5 + 9 * rand(), k);
        continue;
      }
      const tint = rand();
      polygon(
        c,
        square(pt, 0.03, 0.03, 0.94, 0.94),
        tint < 0.25 ? '#edeade' : tint < 0.5 ? '#f5f3ea' : '#efede3',
      );
      const wide = rand() < 0.37;
      const rows = 2 + Math.floor(rand() * 3),
        cols = wide ? 2 : 3;
      const edge = 0.09,
        du = 0.82 / cols,
        dv = 0.82 / rows;
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const x = edge + i * du,
            y = edge + j * dv;
          if (rand() < 0.12) {
            if (rand() < 0.6) {
              polygon(c, square(pt, x, y, 0.91 * du, 0.94 * dv), '#dcebc9');
              for (let k = 0; k < 3; k++)
                tree(c, pt(x + rand() * du, y + rand() * dv), 3 + rand() * 5, k);
            }
            continue;
          }
          const a = x + 0.04 * du,
            b = y + 0.05 * dv,
            w = du * (0.67 + 0.23 * rand()),
            h = dv * (0.62 + 0.26 * rand());
          const footprint = square(pt, a, b, w, h);
          if (rand() < 0.25)
            footprint.splice(
              2,
              1,
              pt(a + w, b + h * 0.63),
              pt(a + w * 0.57, b + h * 0.63),
              pt(a + w * 0.57, b + h),
            );
          polygon(
            c,
            footprint.map((p) => ({ x: p.x + 1.1, y: p.y + 2.7 })),
            '#d1d1c5',
          );
          polygon(c, footprint, structures[Math.floor(rand() * structures.length)]);
        }
      if (rand() > 0.5) {
        polyline(c, [pt(0, 0.5), pt(1, 0.5)]);
        stroke(c, '#fffdf9', 5);
      }
    }
  const along = (dir: -1 | 1, offset: number) =>
    Array.from({ length: 141 }, (_, i) => {
      const y = -220 + 19 * i;
      return { x: bank(y, dir) + offset * dir, y };
    });
  for (const direction of [-1, 1] as const) {
    polyline(c, along(direction, 7));
    stroke(c, '#cee6b5', 47);
    polyline(c, along(direction, 4));
    stroke(c, '#fffef3', 4);
    along(direction, 10)
      .filter((_, i) => i % 2 === 0)
      .forEach((p, i) => tree(c, p, 7, i));
  }
  const water = c.createLinearGradient(1180, 0, 1830, H);
  water.addColorStop(0, '#9fd5d9');
  water.addColorStop(0.5, '#91cfda');
  water.addColorStop(1, '#abdeda');
  polyline(c, [...along(-1, 0), ...along(1, 0).reverse()], true);
  c.fillStyle = water;
  c.fill();
  stroke(c, '#83c7cd', 2);
  for (const d of [-1, 1] as const) {
    polyline(c, along(d, -5));
    stroke(c, '#ceeeea88', 8);
    polyline(c, along(d, -18));
    stroke(c, '#e5ffff59', 1.5);
  }
  const rand = random(1771);
  for (let i = 0; i < 90; i++) {
    const y = rand() * H,
      x = stream(y) + (rand() - 0.5) * 110;
    polyline(c, [
      { x, y },
      { x: x + 6 + 19 * rand(), y: y + 1 },
    ]);
    stroke(c, '#ebffff8f', 1.8);
  }
  for (const [y, d] of [
    [330, -1],
    [570, 1],
    [675, 1],
    [1030, -1],
    [1575, -1],
    [1830, 1],
  ] as const) {
    const x = bank(y, d);
    polyline(c, [
      { x, y },
      { x: x - d * 25, y: y + 3 },
      { x: x - d * 25, y: y + 24 },
    ]);
    stroke(c, '#87b8bc', 9);
    stroke(c, '#e9dbbf', 6);
  }
  return { tile, border, ratio };
}
type Texture = ReturnType<typeof cityTexture>;
type Occupied = { x: number; y: number; rx: number; ry: number };
export function overlaps(a: Occupied, b: Occupied) {
  return Math.abs(a.x - b.x) < a.rx + b.rx && Math.abs(a.y - b.y) < a.ry + b.ry;
}
function labels(c: Context, v: View, n: Network) {
  const taken: Occupied[] = [];
  for (const site of n.sites) taken.push({ ...screen(v, n.nodes[site.node]), rx: 20, ry: 20 });
  for (const area of n.areas) taken.push({ ...screen(v, n.nodes[area.node]), rx: 10, ry: 10 });
  function reserve(point: Point, rx: number, ry: number, offsets: number[][] = [[0, 0]]) {
    const p = screen(v, point);
    for (const [dx, dy] of offsets) {
      const rect = { x: p.x + dx, y: p.y + dy, rx, ry };
      if (rect.x < rx || rect.x > v.width - rx || rect.y < ry || rect.y > v.height - ry) continue;
      if (taken.some((a) => overlaps(a, rect))) continue;
      taken.push(rect);
      return local(v, rect);
    }
    return null;
  }
  const scale = Math.min(1.23, Math.max(0.87, Math.sqrt(v.k / 0.34)));
  for (const [i, j, zh, en] of boroughs) {
    const p = reserve(address(i, j), Math.max(28, en.length * 3.6) * scale, 19 * scale, [
      [0, 6],
      [0, -24],
      [0, 38],
      [-36, 7],
      [36, 7],
      [-40, 30],
      [40, -18],
      [0, -42],
      [0, 51],
    ]);
    if (!p) continue;
    p.y -= (6 * scale) / v.k;
    text(c, v, p, zh, 14 * scale, '#687269', 0, '#f8f7edcf', 650);
    text(
      c,
      v,
      { ...p, y: p.y + (15 * scale) / v.k },
      en.split('').join(' '),
      9 * scale,
      '#79847a',
      0,
      '#f8f7eddf',
      700,
    );
  }
  if (v.k > 0.255)
    for (const [u, w, label] of parks) {
      const p = reserve(address(u, w), 24 * scale, 8 * scale, [
        [0, 0],
        [5, -12],
        [-9, 10],
      ]);
      if (p) text(c, v, p, label, 10 * scale, '#53844e', 0, '#edfadbd9');
    }
  for (const y of [625, 1470, 2020]) {
    const p = reserve({ x: stream(y), y }, 10, 23);
    if (p) text(c, v, p, '榕  江', 12 * scale, '#498b9c', 1.45, '#b7e2e8aa');
  }
  if (v.k < 0.21) return;
  const streets = new Map<string, Point[]>();
  for (const r of n.roads) {
    const i = r.a % COLS,
      j = Math.floor(r.a / COLS);
    if (
      !(r.type === 'avenue' && (i * 31 + j * 7) % 5 === 1) &&
      !(r.type === 'bridge' && v.k > 0.49) &&
      !(r.type === 'street' && v.k > 0.61 && (i * 29 + j * 13) % 5 === 2)
    )
      continue;
    const p = n.nodes[r.a],
      q = n.nodes[r.b];
    const angle = Math.atan2(q.y - p.y, q.x - p.x);
    const horizontal = Math.abs(q.x - p.x) > Math.abs(q.y - p.y);
    const mid = interpolate(p, q, 0.48),
      previous = streets.get(r.name) ?? [];
    if (previous.some((point) => distance(mid, point) * v.k < 325)) continue;
    const pos = reserve(mid, horizontal ? 24 : 8, horizontal ? 8 : 24);
    if (!pos) continue;
    streets.set(r.name, [...previous, pos]);
    text(c, v, pos, r.name, Math.min(11, 9.8 * scale), '#858a80', angle, '#fffdfaee', 500);
  }
}
function streetGrid(c: Context, v: View, n: Network, example: boolean) {
  for (const type of ['street', 'path', 'avenue', 'bridge'] as const) {
    c.beginPath();
    for (const e of n.roads)
      if (e.type === type) {
        c.moveTo(...point(n.nodes[e.a]));
        c.lineTo(...point(n.nodes[e.b]));
      }
    const width = example
      ? Math.max(2 / v.k, { street: 12, avenue: 23, bridge: 27, path: 7 }[type])
      : { street: 4, avenue: 7, bridge: 8, path: 3 }[type] / v.k;
    if (type === 'bridge') stroke(c, '#80aeb1', width + 5 / v.k);
    stroke(c, example ? '#d9d9cc' : '#b3bfb7', width + (type === 'path' ? 1.4 : 2) / v.k);
    stroke(c, type === 'path' ? '#fff9df' : '#fffffc', width);
    if (type === 'avenue' || type === 'bridge') stroke(c, '#eee9d9', Math.max(width * 0.24, 1.2 / v.k));
  }
}
const ramp = ['#eb8159', '#edac54', '#c5bd5c', '#79b579', '#1d8669'];
export const grade = (rate: number) => (rate >= 1 ? '#138266' : rate >= 0.5 ? '#e2a52d' : '#df714d');
export function demand(m: Matrix, n: Network) {
  const flow = n.roads.map(() => 0);
  for (const row of m.pairs)
    for (const pair of row)
      if (pair.assigned && pair.best) for (const i of pair.best.roads) flow[i] += pair.assigned;
  return flow;
}
function arrow(c: Context, p: Point, angle: number, size: number) {
  c.save();
  c.translate(...point(p));
  c.rotate(angle);
  polyline(c, [
    { x: -size, y: -size },
    { x: 0, y: 0 },
    { x: -size, y: size },
  ]);
  stroke(c, 'white', size * 0.72);
  c.restore();
}
function routeLine(c: Context, v: View, n: Network, path: number[], main: boolean) {
  if (path.length < 2) return;
  const coords = path.map((i) => n.nodes[i]);
  polyline(c, coords);
  if (!main) c.setLineDash([5 / v.k, 4 / v.k]);
  stroke(c, main ? '#ffffff' : '#ffffffc9', (main ? 10 : 5) / v.k);
  stroke(c, main ? '#00684d' : '#347b73ac', (main ? 6.5 : 2.6) / v.k);
  if (main) {
    stroke(c, '#06a071', 3.4 / v.k);
    for (let j = 1; j < coords.length; j++) {
      const a = coords[j - 1],
        b = coords[j];
      if (distance(a, b) * v.k >= 28)
        arrow(c, interpolate(a, b, 0.5), Math.atan2(b.y - a.y, b.x - a.x), 3 / v.k);
    }
  }
  c.setLineDash([]);
}

export function draw(
  c: Context,
  v: View,
  n: Network,
  r: Rules,
  texture: Texture | null,
  mode: Mode,
  layer: Layer,
  flow: number[],
  paths: Paths,
  road: number,
  details: boolean,
) {
  const { width: w, height: h, k } = v;
  c.save();
  c.fillStyle = texture ? '#edece2' : '#f1f3ef';
  c.fillRect(0, 0, w, h);
  c.translate(w / 2, h / 2);
  c.scale(k, k);
  c.translate(-v.cx, -v.cy);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  if (texture) {
    c.imageSmoothingQuality = 'high';
    c.drawImage(
      texture.tile,
      -texture.border,
      -texture.border,
      texture.tile.width / texture.ratio,
      texture.tile.height / texture.ratio,
    );
  }
  streetGrid(c, v, n, !!texture);
  if (texture && details) labels(c, v, n);
  for (const [i, e] of n.roads.entries()) {
    const closed = !openAt(e.open, r.scene);
    if (
      mode === 'road' ||
      layer === 'shade' ||
      (layer === 'flow' && flow[i] > 0) ||
      closed ||
      road === i
    ) {
      const a = n.nodes[e.a],
        b = n.nodes[e.b];
      polyline(c, [a, b]);
      if (closed) c.setLineDash([5 / k, 4 / k]);
      if (i === road) {
        stroke(c, '#fff', 11 / k);
        stroke(c, closed ? '#d55633' : '#0d6356', 7 / k);
      } else if (closed) stroke(c, '#ce624a', 4 / k);
      else if (layer === 'flow' && flow[i])
        stroke(c, '#157960cf', Math.min(10, 1 + Math.sqrt(flow[i]) * 0.32) / k);
      else if (layer === 'shade' || mode === 'road') {
        stroke(
          c,
          ramp[Math.min(4, Math.floor(e.shade / 20))] + 'cc',
          (e.type === 'avenue' ? 4.5 : 3.5) / k,
        );
      }
      c.setLineDash([]);
      if (closed) {
        const p = interpolate(a, b, 0.5);
        dot(c, p, 7 / k, '#c85639');
        polyline(c, [
          { x: p.x - 3.6 / k, y: p.y },
          { x: p.x + 3.6 / k, y: p.y },
        ]);
        stroke(c, '#fff', 2 / k);
      }
    }
  }
  if (mode === 'new')
    for (const p of n.nodes) {
      dot(c, p, 3.6 / k, '#fff');
      dot(c, p, 2.4 / k, '#367b67');
    }
  if (mode === 'explore') {
    for (const path of paths.other) routeLine(c, v, n, path, false);
    routeLine(c, v, n, paths.active, true);
  }
  c.restore();
}

export function pathFrom(
  matrix: Matrix,
  n: Network,
  i: number,
  j: number,
  which: 'best' | 'cool' | 'fast',
) {
  const p = matrix.pairs[i]?.[j]?.[which];
  return p ? itinerary(n, n.areas[i].node, p) : [];
}
