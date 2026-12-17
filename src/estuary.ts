import { distance, validate, type Case, type Kind, type Network, type Point, type Road } from './city';

export const COLS = 22,
  ROWS = 16,
  W = 3140,
  H = 2180;
export const at = (u: number, v: number) => v * COLS + u;
export function stream(y: number) {
  return 1540 + 175 * Math.sin(0.0026 * y + 0.48) + 62 * Math.sin(0.005 * y + 1.18);
}
export function bank(y: number, dir: -1 | 1) {
  return stream(y) + dir * (93 + 25 * Math.sin(0.004 * y + 0.7));
}
export function grid(u: number, v: number): Point {
  const west = u <= 10;
  const t = (west ? u : u - 11) / 10;
  const y = (H * v) / 15 + 68 * Math.sin(0.22 * u + 0.47 * v) + u * 5.2 - 62 + 18 * Math.sin(0.41 * v);
  const x = west ? t * (bank(y, -1) - 18) : (bank(y, 1) + 18) * (1 - t) + t * W;
  return {
    x: x + Math.sin(t * Math.PI) * (34 * Math.sin(0.85 * v + 0.2 * u) + 48 * Math.cos(t * 6.28)),
    y,
  };
}
export const lawns = new Set([
  '2,4',
  '2,5',
  '3,5',
  '8,7',
  '9,7',
  '9,8',
  '14,4',
  '15,4',
  '14,5',
  '15,5',
  '18,10',
  '18,11',
  '19,11',
  '4,11',
  '5,11',
  '6,11',
  '6,12',
  '7,2',
  '8,2',
  '11,10',
  '11,11',
  '11,12',
  '0,10',
  '17,0',
  '17,1',
  '17,2',
  '1,0',
  '1,1',
  '9,13',
  '9,14',
]);
export const boroughs = [
  [3.7, 2.9, '枫 溪', 'FENGXI'],
  [7.1, 5.1, '西 岸', 'WEST BANK'],
  [3.1, 8.4, '梧 桐 坊', 'WUTONG'],
  [7.4, 11.5, '南 埠', 'SOUTH QUAY'],
  [14.4, 2.6, '青 石', 'QINGSHI'],
  [17.7, 5.5, '望 江', 'RIVERSIDE'],
  [13.6, 8.9, '东 桥', 'EAST BRIDGE'],
  [17.2, 12.65, '绣 湖', 'XIUHU'],
] as const;
export const parks = [
  [2.7, 5.3, '枫溪公园'],
  [9.1, 7.55, '滨水花园'],
  [14.95, 4.89, '青石公园'],
  [5.6, 11.55, '绿堤公园'],
  [18.87, 11.5, '绣湖湿地'],
  [11.5, 11.55, '江湾绿道'],
] as const;
const bridges = new Map([
  [2, '枫溪桥'],
  [6, '云帆桥'],
  [9, '双榕桥'],
  [13, '南埠桥'],
]);
const avenues = [
  '栖云北街',
  '南园街',
  '翠竹大道',
  '榆荫巷',
  '白鸽街',
  '银杏路',
  '望江大道',
  '虹桥路',
  '灯塔街',
  '长堤大道',
  '锦绣路',
  '望海街',
  '山水巷',
  '南川大道',
  '枫香路',
  '春和街',
];
const lanes = [
  '清风路',
  '枫溪路',
  '莲心路',
  '华光大道',
  '云岚巷',
  '海棠街',
  '行远路',
  '梧桐大道',
  '落霞街',
  '西河路',
  '滨河西路',
  '滨河东路',
  '江湾路',
  '荷香街',
  '青石大道',
  '松林路',
  '晨曦巷',
  '同德街',
  '绣湖大道',
  '悦华路',
  '初阳巷',
  '东城路',
];
export function estuary(): Case {
  const n: Network = {
    synthetic: true,
    name: '清汀市 · 榕湾区',
    center: { lon: 0, lat: 0 },
    nodes: [],
    roads: [],
    areas: [],
    sites: [],
  };
  for (let v = 0; v < ROWS; v++) for (let u = 0; u < COLS; u++) n.nodes.push(grid(u, v));
  function road(u: number, v: number, dx: number, dy: number, type: Road['type'], name: string) {
    const a = at(u, v),
      b = at(u + dx, v + dy);
    const avenue = type === 'avenue',
      park = type === 'path',
      bridge = type === 'bridge';
    const h = (a * 67 + b * 31 + v * 113) % 101;
    const trees = lawns.has(u + ',' + v) || lawns.has(u - 1 + ',' + v) || lawns.has(u + ',' + (v - 1));
    const shade = bridge
      ? 8
      : park
        ? 94
        : trees
          ? 70 + (h % 23)
          : avenue
            ? 16 + (h % 21)
            : 21 + (h % 57);
    n.roads.push({
      a,
      b,
      meters: Math.round(distance(n.nodes[a], n.nodes[b])),
      shade,
      wait: bridge ? 26 : avenue ? 14 : h % 5,
      open: bridge && (v === 6 || v === 9) ? 3 : 7,
      stairs: (park && h % 3 === 0) || (bridge && v === 13),
      type,
      name,
    });
  }
  for (let v = 0; v < ROWS; v++)
    for (let u = 0; u < COLS; u++) {
      if (u < COLS - 1) {
        if (u !== 10) road(u, v, 1, 0, bridges.has(v) ? 'avenue' : 'street', avenues[v]);
        else if (bridges.has(v)) road(u, v, 1, 0, 'bridge', bridges.get(v)!);
      }
      if (v < ROWS - 1) road(u, v, 0, 1, [3, 7, 14, 18].includes(u) ? 'avenue' : 'street', lanes[u]);
      if (lawns.has(u + ',' + v)) road(u, v, 1, 1, 'path', '林荫步道');
    }
  const communities: [number, number, string, number, number?, boolean?][] = [
    [8, 6, '银杏里', 410, 96],
    [2, 2, '风荷苑', 265],
    [5, 2, '榆溪新村', 350, 89, true],
    [8, 3, '西河公寓', 446],
    [1, 6, '翠竹园', 289, 90],
    [5, 5, '云杉里', 290],
    [3, 9, '梧桐西里', 345],
    [6, 8, '锦绣小区', 410, 83, true],
    [9, 10, '长堤花园', 316],
    [2, 12, '西塘新村', 294],
    [4, 13, '新桥社区', 320, 92],
    [8, 13, '南埠公馆', 375],
    [12, 3, '荷香里', 408, 91],
    [15, 1, '青石新村', 300],
    [18, 3, '锦江东里', 360],
    [20, 5, '东郡华庭', 236, 78, true],
    [15, 6, '松林新城', 359],
    [12, 8, '江湾里', 386],
    [17, 8, '望江花园', 420, 88],
    [20, 9, '朝晖新村', 315],
    [13, 11, '金榕小区', 350],
    [16, 12, '春和里', 380, 96],
    [19, 13, '绣湖花园', 305],
    [13, 14, '月桂新居', 228, 80, true],
  ];
  for (const [u, v, name, people, speed, stepFree] of communities)
    n.areas.push({
      name,
      node: at(u, v),
      people,
      priority: !!speed,
      speed: speed ?? 122,
      stepFree: !!stepFree,
    });
  function site(
    u: number,
    v: number,
    name: string,
    kind: Kind,
    capacity: number,
    price = 0,
    stepFree = true,
    open = 7,
  ) {
    n.sites.push({ name, kind, node: at(u, v), capacity, price, stepFree, open });
  }
  site(4, 3, '枫溪图书馆', 'book', 960);
  site(6, 6, '白鸽文化馆', 'gallery', 830);
  site(4, 10, '梧桐邻里中心', 'hall', 1150);
  site(8, 12, '南埠书房', 'book', 660);
  site(14, 3, '青石社区中心', 'hall', 720);
  site(18, 6, '望江商场', 'market', 1050, 0, false);
  // The sports hall is the staging area during the bridge works scenario.
  site(13, 9, '金榕体育馆', 'gym', 960, 0, true, 3);
  site(18, 12, '绣湖文化馆', 'gallery', 720);
  site(9, 4, '西岸绿驿', 'park', 540, 28);
  site(2, 7, '绿荫学校', 'school', 590, 34);
  site(7, 9, '锦绣活动室', 'hall', 550, 31);
  site(3, 13, '西塘阅读站', 'book', 435, 23);
  site(12, 5, '江湾驿站', 'park', 610, 32);
  site(19, 3, '松涛小学', 'school', 670, 39, true, 5);
  site(15, 8, '东桥书房', 'book', 480, 24);
  site(20, 11, '朝晖邻里站', 'hall', 440, 26);
  site(14, 13, '南川公园驿站', 'park', 620, 36);
  return validate({
    net: n,
    rules: {
      walk: 720,
      sun: 462,
      weight: 48,
      prioritize: true,
      budget: 85,
      limit: 3,
      scene: 0,
      selected: (1 << 10) | (1 << 12),
    },
  });
}
