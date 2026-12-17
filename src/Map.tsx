import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  Check,
  ChevronDown,
  LocateFixed,
  MapPinPlus,
  Minus,
  MousePointer2,
  Plus,
  Search,
  Route,
  Trees,
  X,
  ChartPie,
  Eye,
  EyeOff,
  Map as MapIcon,
  Construction,
  Users,
  MoveUpRight,
  MapPin,
  Layers,
  SlidersHorizontal,
} from 'lucide-react';
import {
  SCENARIOS,
  openAt,
  selected,
  clamp,
  propose,
  distance,
  type Network,
  type Pick,
  type Point,
  count,
  percent,
} from './city';
import {
  bounds,
  cityTexture,
  demand,
  draw,
  fit,
  grade,
  hasBasemap,
  local,
  nearest,
  pathFrom,
  screen,
  closestRoad,
  type Layer,
  type View,
  type Mode,
} from './cartography';
import { IconButton, RecordGlyph, Switch, symbols, useWork, locName, type Work } from './ui';
import { Detail } from './Inspector';

const layerOptions = [
  ['coverage', '覆盖', ChartPie],
  ['shade', '遮阴', Trees],
  ['flow', '人流', Route],
] as const;
const tools = [
  ['explore', '选择社区或场馆', MousePointer2],
  ['new', '在路口增加候选场馆', MapPinPlus],
  ['road', '选取路段并编辑', Construction],
] as const;
const labelOf = (v: Pick) =>
  v.kind === 'area' ? '社区' : v.kind === 'site' ? '场馆' : '路段 #' + (v.id + 1);

function SearchBox() {
  const { c, choose } = useWork(),
    n = c.net;
  const [q, setQ] = useState(''),
    [focused, set] = useState(false);
  const [index, highlight] = useState(0);
  const results = useMemo(() => {
    const results: Pick[] = [];
    const query = q.trim().toLocaleLowerCase();
    const add = (kind: Pick['kind'], list: { name: string }[]) =>
      list.forEach(({ name }, id) => {
        if (
          results.length < 16 &&
          (name.toLocaleLowerCase().includes(query) || (kind === 'road' && '#' + (id + 1) === query))
        )
          results.push({ kind, id });
      });
    add('area', n.areas);
    add('site', n.sites);
    add('road', n.roads);
    return results;
  }, [n, q]);
  const go = (p: Pick) => {
    choose(p, true);
    set(false);
    setQ('');
    highlight(0);
  };
  return (
    <div
      className="map-search float"
      onFocus={() => set(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) set(false);
      }}
    >
      <Search />
      <input
        aria-label="搜索社区、场馆、道路"
        placeholder="搜索社区、场馆、道路"
        value={q}
        onClick={() => set(true)}
        onChange={(e) => {
          setQ(e.target.value);
          highlight(0);
          set(true);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === 'Escape') {
            e.stopPropagation();
            e.currentTarget.blur();
            setQ('');
          }
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const next = clamp(
              index + (e.key === 'ArrowUp' ? -1 : 1),
              0,
              Math.max(0, results.length - 1),
            );
            highlight(next);
            e.currentTarget.parentElement
              ?.querySelectorAll('.matches button')
              [next]?.scrollIntoView({ block: 'nearest' });
          }
          if (e.key === 'Enter' && results[index]) {
            go(results[index]);
            e.currentTarget.blur();
          }
        }}
      />
      {q ? (
        <IconButton
          label="清空搜索"
          icon={X}
          action={() => {
            setQ('');
            highlight(0);
          }}
        />
      ) : (
        <MapPin className="faint" />
      )}
      {focused && (
        <div className="matches float">
          {results.length === 0 ? (
            <p>没有匹配的地名</p>
          ) : (
            results.map((p, i) => (
              <button key={p.kind + p.id} className={index === i ? 'marked' : ''} onClick={() => go(p)}>
                <RecordGlyph value={p} />
                <span>{locName(c, p)}</span>
                <small>{labelOf(p)}</small>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
function resolution(k: number) {
  const ideal = 86 / k;
  const power = 10 ** Math.floor(Math.log10(ideal));
  const meters = [5, 2, 1].find((x) => x * power <= ideal)! * power;
  return {
    text: meters >= 1000 ? meters / 1000 + ' km' : +meters.toPrecision(3) + ' m',
    width: meters * k,
  };
}
const visible = (p: Point, v: View) =>
  p.x >= -50 && p.y >= -50 && p.x < v.width + 50 && p.y < v.height + 50;
function selectedRoutes({ pick: p, m, c, to, alt }: Work) {
  const n = c.net;
  if (p?.kind === 'area' && to >= 0) {
    return {
      active: pathFrom(m, n, p.id, to, alt),
      other: m.pairs[p.id].flatMap((s, j) =>
        s.assigned && j !== to ? [pathFrom(m, n, p.id, j, 'best')] : [],
      ),
    };
  }
  if (p?.kind === 'site') {
    const served = m.pairs
      .flatMap((row, i) => (row[p.id].assigned ? [i] : []))
      .sort((a, b) => m.pairs[b][p.id].assigned - m.pairs[a][p.id].assigned);
    return {
      active: served.length ? pathFrom(m, n, served[0], p.id, 'best') : [],
      other: served.slice(1).map((i) => pathFrom(m, n, i, p.id, 'best')),
    };
  }
  return { active: [], other: [] };
}

type Visibility = { areas: boolean; sites: boolean; future: boolean; details: boolean; names: boolean };
function Markers({ v, show }: { v: View; show: Visibility }) {
  const { stats, pick, choose, c, to, mode } = useWork(),
    { net: n, rules: r } = c;
  const focused = pick?.kind === 'area' ? pick.id : -1;
  return (
    <div className={'markers ' + (mode === 'explore' ? '' : 'muted')} aria-hidden={mode !== 'explore'}>
      {n.areas.map((a, i) => {
        const p = screen(v, n.nodes[a.node]),
          s = stats.areas[i],
          chosen = focused === i;
        if (!visible(p, v) || (!show.areas && !chosen)) return null;
        const color = grade(s.rate),
          size = clamp(Math.sqrt(a.people) * 0.97, 14, 32);
        const hint = `${a.name} · ${s.served}/${a.people} 人 · ${s.reason}`;
        const coincident = n.sites.some((site) => site.node === a.node);
        return (
          <button
            key={'a' + i}
            className={'area-dot ' + (chosen ? 'chosen' : '')}
            title={hint}
            aria-label={'社区 ' + a.name}
            aria-pressed={chosen}
            style={{ left: p.x - (coincident ? 15 : 0), top: p.y, color }}
            disabled={mode !== 'explore'}
            onClick={() => choose({ kind: 'area', id: i })}
          >
            <i className="catchment" style={{ width: size * 2.5, height: size * 2.5 }} />
            <i className="dot" style={{ width: size * 0.74, height: size * 0.74 }} />
            {chosen && (
              <span className="origin-label">
                {a.name}
                <b>{percent(s.served, a.people)}</b>
              </span>
            )}
            {!chosen && show.names && v.k > 0.43 && <span className="place-label">{a.name}</span>}
          </button>
        );
      })}
      {n.sites.map((s, j) => {
        const p = screen(v, n.nodes[s.node]),
          chosen = pick?.kind === 'site' && pick.id === j,
          target = focused >= 0 && to === j;
        const planned = selected(r, j),
          closed = !openAt(s.open, r.scene),
          candidate = s.price && !planned;
        if (!visible(p, v) || (!chosen && !target && !(candidate ? show.future : show.sites)))
          return null;
        const Icon = candidate ? Plus : symbols[s.kind];
        const hint =
          s.name +
          ' · ' +
          (closed
            ? '当前情景关闭'
            : candidate
              ? s.price + ' 点 · 容量 ' + count(s.capacity) + ' 人'
              : stats.used[j] + ' / ' + s.capacity + ' 人');
        const overlap = n.areas.some((a) => a.node === s.node);
        const duplicates = n.sites.slice(0, j).filter((a) => a.node === s.node).length;
        return (
          <button
            key={'s' + j}
            className={[
              'site-dot',
              chosen || target ? 'selected' : '',
              candidate ? 'candidate' : planned ? 'proposal' : '',
              closed ? 'closed' : '',
            ].join(' ')}
            title={hint}
            aria-label={'场馆 ' + s.name}
            aria-pressed={chosen}
            style={{ left: p.x + (overlap ? 14 : 0) + duplicates * 23, top: p.y }}
            disabled={mode !== 'explore'}
            onClick={() => choose({ kind: 'site', id: j })}
          >
            <span className="token">
              <Icon />
            </span>
            {chosen || target ? (
              <span className="place-label pinned">{s.name}</span>
            ) : show.names && v.k > 0.39 && !candidate ? (
              <span className="place-label">{s.name}</span>
            ) : null}
            {planned && !closed && (
              <i className="verified">
                <Check />
              </i>
            )}
          </button>
        );
      })}
    </div>
  );
}
function targetPoint(n: Network, p: Pick) {
  if (p.kind === 'road') {
    const e = n.roads[p.id];
    const a = n.nodes[e.a],
      b = n.nodes[e.b];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }
  return n.nodes[(p.kind === 'area' ? n.areas : n.sites)[p.id].node];
}

export function MapStage({ parameters }: { parameters: () => void }) {
  const work = useWork();
  const { c, m, mode, pick, tool, choose, change, focus, say, dialog } = work;
  const { net: n, rules: r } = c;
  const surface = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [size, resize] = useState({ width: 0, height: 0 });
  const [layer, setLayer] = useState<Layer>('coverage');
  const [drawer, setDrawer] = useState(false),
    [legend, toggle] = useState(true);
  const [show, settings] = useState<Visibility>({
    areas: true,
    sites: true,
    future: true,
    details: true,
    names: true,
  });
  const [camera, move] = useState<{ cx: number; cy: number; zoom: number } | null>(null);
  const [dragging, drag] = useState(false);
  const box = useMemo(() => bounds(n.nodes), [n.nodes]);
  const base = useMemo(() => fit(box, size.width, size.height), [box, size]);
  const example = useMemo(() => hasBasemap(n), [n.nodes, n.synthetic]);
  const texture = useMemo(() => (example ? cityTexture() : null), [example]);
  const mobile = size.width <= 560;
  const initial = example
    ? Math.max(1.33, Math.min(12, Math.max(size.height / 2220, size.width / 3480) / base.k))
    : 1;
  const origin = camera ?? { cx: base.cx, cy: base.cy, zoom: initial };
  const v = { ...size, cx: origin.cx, cy: origin.cy, k: base.k * origin.zoom };
  const scale = resolution(v.k);
  const paths = selectedRoutes(work);
  const traffic = useMemo(() => demand(m, n), [m, n]);
  const dragStart = useRef<{ pt: Point; id: number; cx: number; cy: number; zoom: number } | null>(null);
  const [hover, preview] = useState<{ id: number; point: Point } | null>(null);
  const zoom = (factor: number, anchor: Point = { x: size.width / 2, y: size.height / 2 }) => {
    const z = clamp(origin.zoom * factor, 0.62, 24);
    const p = local(v, anchor),
      q = local({ ...v, k: base.k * z }, anchor);
    move({ zoom: z, cx: v.cx + p.x - q.x, cy: v.cy + p.y - q.y });
  };
  useLayoutEffect(() => {
    const node = surface.current!;
    const watch = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      resize({ width: Math.round(width), height: Math.round(height) });
    });
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    move(null);
  }, [n.nodes]);
  // Keep the active route in the unobscured portion of the map. Once
  // the user manually pans the map further, respect that change of view.
  useLayoutEffect(() => {
    if (!pick || !size.width || !size.height) return;
    const route = paths.active.map((id) => n.nodes[id]);
    const point = targetPoint(n, pick);
    const specific = focus?.target === pick;
    const positions = route.length ? route : [point];
    const area = bounds(positions);
    const moveForPanel =
      mobile ||
      positions.some((q) => {
        const p = screen(v, q);
        return (
          p.x < 65 ||
          p.y < 92 ||
          p.x > v.width - 40 ||
          p.y > v.height - 68 ||
          (p.x > v.width - 305 && p.y > v.height - 395)
        );
      });
    if (!specific && !moveForPanel) return;
    const left = mobile ? 66 : 80,
      right = mobile ? 38 : Math.min(320, v.width * 0.4);
    const top = mobile ? 105 : 100,
      bottom = mobile ? Math.min(v.height * 0.52, 310) : 95;
    const width = Math.max(75, v.width - left - right),
      height = Math.max(75, v.height - top - bottom);
    const zoom = clamp(
      Math.min(
        Math.max(origin.zoom, specific ? 1.75 : 1),
        width / (Math.max(1, area.maxX - area.minX) * base.k),
        height / (Math.max(1, area.maxY - area.minY) * base.k),
      ),
      0.62,
      24,
    );
    const cx = (area.minX + area.maxX) / 2 + (right - left) / 2 / (base.k * zoom);
    const cy = (area.minY + area.maxY) / 2 + (bottom - top) / 2 / (base.k * zoom);
    move({ cx, cy, zoom });
  }, [focus, pick, work.to, work.alt, size.width, size.height]);
  useEffect(() => {
    const node = surface.current!;
    function wheel(e: WheelEvent) {
      if (e.target instanceof Element && e.target.closest('.float,.inspector')) return;
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      const b = node.getBoundingClientRect();
      zoom(Math.exp(-clamp(e.deltaY, -150, 150) * 0.0022), {
        x: e.clientX - b.left,
        y: e.clientY - b.top,
      });
    }
    node.addEventListener('wheel', wheel, { passive: false });
    return () => node.removeEventListener('wheel', wheel);
  });
  useLayoutEffect(() => {
    const element = canvas.current!;
    if (!v.width || !v.height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (element.width !== Math.round(v.width * dpr) || element.height !== Math.round(v.height * dpr)) {
      element.width = Math.round(v.width * dpr);
      element.height = Math.round(v.height * dpr);
    }
    const ctx = element.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(
      ctx,
      v,
      n,
      r,
      texture,
      mode,
      layer,
      traffic,
      paths,
      pick?.kind === 'road' ? pick.id : mode === 'road' ? (hover?.id ?? -1) : -1,
      show.details,
    );
  });
  function pointer(e: PointerEvent<HTMLCanvasElement>) {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (!e.isPrimary || e.button !== 0) return;
    setDrawer(false);
    dragStart.current = { id: e.pointerId, pt: pointer(e), ...origin };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function relocate(e: PointerEvent<HTMLCanvasElement>) {
    const a = dragStart.current,
      p = pointer(e);
    if (!a) {
      if (mode === 'explore') return;
      const q = local(v, p);
      const { index, dist } = mode === 'road' ? closestRoad(n, q) : nearest(n.nodes, q);
      const position = mode === 'new' ? screen(v, n.nodes[index]) : p;
      preview(dist * v.k < (mode === 'new' ? 46 : 18) ? { point: position, id: index } : null);
      return;
    }
    if (a.id !== e.pointerId) return;
    if (distance(a.pt, p) > 4 || dragging) {
      drag(true);
      preview(null);
      move({ zoom: a.zoom, cx: a.cx + (a.pt.x - p.x) / v.k, cy: a.cy + (a.pt.y - p.y) / v.k });
    }
  }
  function finish(e: PointerEvent<HTMLCanvasElement>) {
    const a = dragStart.current;
    if (!a || a.id !== e.pointerId) return;
    const pt = pointer(e),
      q = local(v, pt);
    dragStart.current = null;
    drag(false);
    preview(null);
    if (dragging || distance(a.pt, pt) > 4) return;
    if (mode === 'explore') {
      choose(null);
      return;
    }
    if (mode === 'road') {
      const edge = closestRoad(n, q);
      if (edge.dist * v.k > 18) {
        say('请更靠近道路中心线');
        return;
      }
      choose({ kind: 'road', id: edge.index });
    } else {
      const node = nearest(n.nodes, q);
      if (node.dist * v.k > 46) {
        say('请靠近标出的路口');
        return;
      }
      if (
        change((old) => propose(old, node.index), '候选场馆已添加', { kind: 'site', id: n.sites.length })
      )
        tool('explore');
    }
  }
  const setMode = (m: Mode) => {
    tool(m);
    setDrawer(false);
    preview(null);
    if (m !== 'explore') choose(null);
  };
  return (
    <section
      className={'map-stage ' + (pick ? 'with-detail' : '')}
      ref={surface}
      aria-label="交互式规划地图"
    >
      <canvas
        ref={canvas}
        aria-label="路网底图，可滚轮缩放、拖动和选择"
        className={dragging ? 'dragging' : mode}
        onPointerDown={start}
        onPointerMove={relocate}
        onPointerUp={finish}
        onPointerCancel={() => {
          dragStart.current = null;
          drag(false);
        }}
        onPointerLeave={() => preview(null)}
        onDoubleClick={(e) => {
          if (mode === 'explore') {
            const b = e.currentTarget.getBoundingClientRect();
            zoom(1.6, { x: e.clientX - b.left, y: e.clientY - b.top });
          }
        }}
      />
      <Markers v={v} show={show} />
      {hover && mode !== 'explore' && (
        <span className="hover" style={{ left: hover.point.x, top: hover.point.y }}>
          {mode === 'road'
            ? n.roads[hover.id].name + ' · ' + n.roads[hover.id].shade + '%'
            : '路口 #' + (hover.id + 1)}
        </span>
      )}
      <div className="map-head">
        <IconButton
          label="推演参数"
          extra="mobile-control float"
          action={parameters}
          icon={SlidersHorizontal}
        />
        <SearchBox />
        <div className="map-layers float">
          {layerOptions.map(([key, label, Icon]) => (
            <button
              key={key}
              aria-label={label + '图层'}
              aria-pressed={layer === key}
              onClick={() => setLayer(key)}
            >
              <Icon />
              {label}
            </button>
          ))}
          <i />
          <IconButton icon={Layers} label="图层设置" pressed={drawer} action={() => setDrawer(!drawer)}>
            <ChevronDown />
          </IconButton>
        </div>
        {drawer && (
          <div className="layer-menu float">
            <h3>地图要素</h3>
            {(
              [
                ['areas', '社区与覆盖率'],
                ['sites', '现有及已选场馆'],
                ['future', '可新增的候选点'],
                ['names', '放大时显示名称'],
                ['details', '示例底图注记'],
              ] as const
            ).map(([key, label]) => (
              <Switch
                key={key}
                label={label}
                value={show[key]}
                on={(value) => settings({ ...show, [key]: value })}
              />
            ))}
            <button
              className="quiet"
              onClick={() => {
                setDrawer(false);
                dialog('guide');
              }}
            >
              <MapIcon />
              图例与计算方法
              <MoveUpRight />
            </button>
          </div>
        )}
      </div>
      {!pick && mode === 'explore' && (
        <button className="float mobile-score" onClick={parameters}>
          <ChartPie />
          <b>{percent(m.now.covered, work.stats.total)}</b>覆盖 · {SCENARIOS[r.scene]}
          <ChevronDown />
        </button>
      )}
      <div className="tools">
        <div className="float stack">
          {tools.map(([key, name, Icon]) => (
            <IconButton
              key={key}
              icon={Icon}
              label={name}
              pressed={mode === key}
              action={() => setMode(mode === key ? 'explore' : key)}
            />
          ))}
        </div>
        <div className="float stack">
          <IconButton label="放大" icon={Plus} action={() => zoom(1.38)} />
          <IconButton label="缩小" icon={Minus} action={() => zoom(1 / 1.38)} />
          <IconButton
            label="显示完整路网"
            icon={LocateFixed}
            action={() => move({ cx: base.cx, cy: base.cy, zoom: 1 })}
          />
        </div>
      </div>
      {mode !== 'explore' && (
        <div className="mode-hint float">
          {mode === 'road' ? (
            <>
              <Construction />
              点选路段，查看或修改通行条件
            </>
          ) : (
            <>
              <MapPinPlus />
              点选路口，添加候选场馆
            </>
          )}
          <IconButton label="退出编辑模式" icon={X} action={() => setMode('explore')} />
        </div>
      )}
      <div className="compass" aria-label="地图上方为北">
        <b>N</b>
        <svg viewBox="0 0 24 26">
          <path fill="#264d43" d="M12 1L21 25 12 20 3 25Z" />
          <path fill="#94b3a7" d="M12 1V20L21 25Z" />
        </svg>
      </div>
      <div className="map-foot">
        <div className={'legend float ' + (legend ? 'expanded' : '')}>
          <button onClick={() => toggle(!legend)} aria-label={legend ? '收起图例' : '展开图例'}>
            {legend ? <EyeOff /> : <Eye />}图例
          </button>
          {legend && (
            <>
              {mode === 'road' || layer === 'shade' ? (
                <span className="shade-ramp">
                  少<i />多 · 遮阴率
                </span>
              ) : layer === 'flow' ? (
                <span className="traffic">
                  <Route />
                  线宽表示分配人数
                </span>
              ) : (
                <>
                  <span>
                    <i />
                    全覆盖
                  </span>
                  <span>
                    <i className="partial" />
                    部分 ≥50%
                  </span>
                  <span>
                    <i className="gap" />
                    低于 50%
                  </span>
                </>
              )}
              <span className="key-site">
                <Users />
                开放场馆
              </span>
              <span className="key-plus">
                <Plus />
                候选
              </span>
            </>
          )}
        </div>
        <div className="scale">
          <i style={{ width: scale.width }}>{scale.text}</i>
          <span>{n.synthetic ? '虚构路网 · 仅供推演' : '导入路网 · 局部投影'}</span>
        </div>
      </div>
      {pick && <Detail key={pick.kind + pick.id} />}
    </section>
  );
}
