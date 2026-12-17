import { useState } from 'react';
import {
  Accessibility,
  ArrowRight,
  ChevronRight,
  ChevronsUpDown,
  Clock3,
  Construction,
  Footprints,
  GitCompareArrows,
  Info,
  Leaf,
  MapPinned,
  Minus,
  PackageOpen,
  PencilLine,
  Plus,
  Route,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  SunMedium,
  Trees,
  Users,
  Wallet,
  X,
  TriangleAlert,
  PanelLeftClose,
  LocateFixed,
} from 'lucide-react';
import {
  SCENARIOS,
  HINTS,
  KINDS,
  active,
  selected,
  count,
  price,
  budgetCount,
  duration,
  percent,
  toggle,
  openAt,
  updateRoad,
  setRules,
  type Rules,
} from './city';
import {
  IconButton,
  Tag,
  SiteStatus,
  Drop,
  Slider,
  Meter,
  Switch,
  RecordGlyph,
  scenes,
  symbols,
  useWork,
  locName,
  topChoice,
} from './ui';

export function Score() {
  const { m, stats, dialog } = useWork();
  const { now, before } = m;
  const gain = now.covered - before.covered;
  const pct = ((100 * now.covered) / stats.total).toFixed(1);
  return (
    <section className="score">
      <div className="score-info">
        <div className="over">
          步行可达覆盖率
          <IconButton label="了解覆盖率" icon={Info} action={() => dialog('guide')} />
        </div>
        <div className="big-number">
          {pct}
          <span>%</span>
        </div>
        <p>
          <strong>{count(now.covered)}</strong> / {count(stats.total)} 人
        </p>
      </div>
      <div className="ring">
        <svg viewBox="0 0 96 96" aria-label={'覆盖率 ' + pct + '%'}>
          <circle cx="48" cy="48" r="38" fill="none" stroke="#e1eae3" strokeWidth="8" />
          <circle
            cx="48"
            cy="48"
            r="38"
            transform="rotate(-90 48 48)"
            fill="none"
            stroke="#1b8360"
            strokeDasharray={pct + ' 100'}
            strokeLinecap="round"
            pathLength={100}
            strokeWidth="8"
          />
          <circle cx="48" cy="48" r="28.5" fill="#e4f3e6" />
        </svg>
        <Footprints />
      </div>
      <div className="score-band">
        <span>
          <Users />
          优先人群 <b>{percent(now.priority, stats.priority)}</b>
        </span>
        <span>
          较现状{' '}
          <b className={gain < 0 ? 'negative' : ''}>
            {gain >= 0 ? '+' : ''}
            {count(gain)} 人
          </b>
        </span>
      </div>
    </section>
  );
}
export function ScenePicker() {
  const { c, change } = useWork();
  return (
    <div className="scenario">
      {SCENARIOS.map((name, i) => {
        const Icon = scenes[i];
        return (
          <button
            aria-pressed={c.rules.scene === i}
            key={name}
            onClick={() => change((old) => setRules(old, { scene: i }))}
            title={HINTS[i]}
          >
            <Icon />
            {name}
          </button>
        );
      })}
    </div>
  );
}
export function Controls({ close }: { close: () => void }) {
  const { c, change, choose, dialog, navigate } = useWork();
  const { net: n, rules: r } = c;
  const [advanced, expand] = useState(false);
  const set = (value: Partial<Rules>) => change((old) => setRules(old, value));
  const spent = price(n.sites, r),
    size = budgetCount(r);
  return (
    <aside className="controls" aria-label="推演参数">
      <div className="left-scroll">
        <div className="area-title">
          <MapPinned />
          <h2 title={n.name}>{n.name}</h2>
          {n.synthetic && <Tag tone="gray">示例</Tag>}
          <IconButton icon={PanelLeftClose} extra="mobile-control" label="收起推演参数" action={close} />
        </div>
        <Score />
        <div className="section">
          <div className="section-title">
            <h3>模拟情景</h3>
            <IconButton label="情景说明" action={() => dialog('guide')} icon={Info} />
          </div>
          <ScenePicker />
          <div className="section-title secondary">
            <h3>步行约束</h3>
            <button className="link" onClick={() => expand(!advanced)}>
              <SlidersHorizontal />
              {advanced ? '收起' : '更多参数'}
            </button>
          </div>
          <Slider
            icon={Clock3}
            label="最长步行时间"
            min={60}
            max={Math.max(1800, r.walk)}
            step={r.walk % 30 ? 1 : 30}
            value={r.walk}
            on={(walk) => set({ walk })}
            format={duration}
          />
          <Slider
            icon={SunMedium}
            label="日晒负担上限"
            min={30}
            max={Math.max(1200, r.sun)}
            step={r.sun % 6 ? 1 : 6}
            value={r.sun}
            on={(sun) => set({ sun })}
            format={duration}
            hint="按遮阴率加权的示意指标，不可推算安全停留时间"
          />
          {advanced && (
            <div className="advanced">
              <Slider
                icon={Trees}
                label="遮阴偏好权重"
                min={0}
                max={100}
                value={r.weight}
                on={(weight) => set({ weight })}
                format={(x) => x + '%'}
              />
              <Switch
                icon={ShieldCheck}
                label="覆盖相同时优先照顾重点社区"
                value={r.prioritize}
                on={(prioritize) => set({ prioritize })}
              />
              <div className="split">
                <span>新增场馆上限</span>
                <Drop label="新增场馆上限" on={(s) => set({ limit: +s })} value={r.limit}>
                  {[0, 1, 2, 3].map((i) => (
                    <option value={i} key={i}>
                      {i} 处
                    </option>
                  ))}
                </Drop>
              </div>
              <Slider
                icon={Wallet}
                label="建设预算"
                min={0}
                max={Math.max(180, r.budget)}
                value={r.budget}
                on={(budget) => set({ budget })}
                format={(x) => x + ' 点'}
              />
            </div>
          )}
        </div>
        <div className="section investment">
          <div className="section-title">
            <h3>
              新增场馆{' '}
              <span>
                {size} / {r.limit}
              </span>
            </h3>
            <button disabled={!size} className="link" onClick={() => set({ selected: 0 })}>
              清空
            </button>
          </div>
          <div className="budget">
            <Wallet />
            建设点数 <b>{spent}</b>
            <span>/ {r.budget}</span>
            <Meter value={spent / (r.budget || 1)} />
          </div>
          {n.sites.map((s, j) => {
            if (!selected(r, j)) return null;
            const Symbol = symbols[s.kind];
            return (
              <div className="selection" key={j}>
                <button
                  onClick={() => {
                    choose({ kind: 'site', id: j }, true);
                    close();
                  }}
                >
                  <Symbol />
                  <span>{s.name}</span>
                  <small>{s.price} 点</small>
                </button>
                <IconButton
                  label={'移除 ' + s.name}
                  icon={X}
                  action={() => change((old) => toggle(old, j))}
                />
              </div>
            );
          })}
          {!size && (
            <button className="empty-add" onClick={() => navigate('data')}>
              <Plus />
              从场馆列表选择候选点
            </button>
          )}
        </div>
      </div>
      <div className="aside-foot">
        <button className="outline" onClick={() => navigate('plans')}>
          <GitCompareArrows />
          查看跨情景对比
          <ChevronRight />
        </button>
      </div>
    </aside>
  );
}

function AreaDetails({ i }: { i: number }) {
  const { c, m, stats, to, dest, alt, alternative, choose } = useWork();
  const { net: n, rules: r } = c,
    a = n.areas[i],
    info = stats.areas[i];
  const targets = topChoice(c, m, i);
  const pair = m.pairs[i][to],
    path = pair?.[alt],
    site = n.sites[to];
  const distance = path?.roads.reduce((len, e) => len + n.roads[e].meters, 0);
  const [steps, show] = useState(false);
  return (
    <>
      <div className="micro-grid">
        <div>
          <span>社区需求</span>
          <b>
            {count(a.people)}
            <small> 人</small>
          </b>
        </div>
        <div>
          <span>已分配</span>
          <b>
            {count(info.served)}
            <small> 人</small>
          </b>
        </div>
        <div>
          <span>覆盖率</span>
          <b>{percent(info.served, a.people)}</b>
        </div>
      </div>
      {info.gap > 0 && (
        <p className="warning">
          <TriangleAlert />
          缺口 {count(info.gap)} 人 · {info.reason}
        </p>
      )}
      {a.stepFree && (
        <p className="footnote">
          <Accessibility />
          仅可通行无台阶路线
        </p>
      )}
      {path && site ? (
        <div className="route-detail">
          <div className="destination">
            <Route />
            <b>可达场馆</b>
            <small>{targets.length} 处</small>
          </div>
          <Drop
            label="目的场馆"
            value={to}
            on={(v) => {
              dest(+v);
              show(false);
            }}
          >
            {targets.map((j) => (
              <option key={j} value={j}>
                {n.sites[j].name} · {m.pairs[i][j].assigned ? m.pairs[i][j].assigned + ' 人' : '未分配'}
              </option>
            ))}
          </Drop>
          {!active(site, r, to) && <p className="warning">仅预览路线 · 场馆未启用或暂停开放</p>}
          <div className="modes">
            {(
              [
                ['best', '综合', Sparkles],
                ['fast', '最快', Clock3],
                ['cool', '少晒', Leaf],
              ] as const
            ).map(([value, label, Icon]) => (
              <button key={value} aria-pressed={alt === value} onClick={() => alternative(value)}>
                <Icon />
                {label}
              </button>
            ))}
          </div>
          <div className="route-stats">
            <span>
              <Footprints />
              {duration(path.walk)}
            </span>
            <span>
              <Sun />
              {duration(path.sun)}
            </span>
            <span>{distance} m</span>
          </div>
          {alt !== 'best' && <p className="footnote">备选走法 · 分配人数按综合路线计算</p>}
          {steps && (
            <ol className="directions">
              {path.roads.length ? (
                path.roads.map((e) => (
                  <li key={e}>
                    <button onClick={() => choose({ kind: 'road', id: e }, true)}>
                      {n.roads[e].name}
                      <span>{n.roads[e].meters} m</span>
                      <ChevronRight />
                    </button>
                  </li>
                ))
              ) : (
                <li>场馆和社区在同一路口</li>
              )}
            </ol>
          )}
          <div className="split">
            <button className="link" onClick={() => show(!steps)}>
              <ChevronsUpDown />
              {steps ? '收起' : '查看路段'}
            </button>
            <button className="link" onClick={() => choose({ kind: 'site', id: to }, true)}>
              场馆详情
              <ArrowRight />
            </button>
          </div>
        </div>
      ) : (
        <p className="empty-info">
          <PackageOpen />
          没有满足步行与日晒上限的场馆，可以调整参数或添加候选点。
        </p>
      )}
    </>
  );
}
function SiteDetails({ j }: { j: number }) {
  const { c, m, stats, change, choose } = useWork();
  const { net: n, rules: r } = c,
    s = n.sites[j],
    used = stats.used[j],
    planned = selected(r, j);
  const served = m.pairs
    .flatMap((row, i) => (row[j].assigned ? [{ i, people: row[j].assigned }] : []))
    .sort((a, b) => b.people - a.people);
  return (
    <>
      <div className="split">
        <span>
          {KINDS[s.kind]} · {s.stepFree ? '无台阶' : '有台阶'}
        </span>
        <SiteStatus j={j} />
      </div>
      <div className="utilization">
        <div className="split">
          <span>已用容量</span>
          <strong>
            {count(used)} / {count(s.capacity)} 人
          </strong>
        </div>
        <Meter value={used / s.capacity} tone={used === s.capacity ? 'amber' : ''} />
      </div>
      {s.price > 0 && (
        <button
          className={planned ? 'outline' : 'primary'}
          onClick={() => change((old) => toggle(old, j), planned ? '已从方案移除' : '已加入当前方案')}
        >
          {planned ? <Minus /> : <Plus />}
          {planned ? '从当前方案移除' : '纳入当前方案'} · {s.price} 点
        </button>
      )}
      {served.length ? (
        <>
          <div className="destination">
            <Users />
            <b>服务社区</b>
            <small>{served.length} 处</small>
          </div>
          <div className="people-list">
            {served.map((row) => (
              <button key={row.i} onClick={() => choose({ kind: 'area', id: row.i }, true)}>
                {n.areas[row.i].name}
                <span>{count(row.people)} 人</span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="empty-info">
          <PackageOpen />
          {active(s, r, j) ? '当前分配未使用此场馆。' : '当前未启用这处场馆。'}
        </p>
      )}
    </>
  );
}
function RoadDetails({ id }: { id: number }) {
  const { c, m, change } = useWork(),
    r = c.rules,
    e = c.net.roads[id],
    open = openAt(e.open, r.scene);
  const total = m.pairs.flat().reduce((v, p) => v + (p.best?.roads.includes(id) ? p.assigned : 0), 0);
  return (
    <>
      <div className="split">
        <span>
          路段 #{id + 1} · {e.meters} m
        </span>
        <Tag tone={open ? 'green' : 'red'}>{open ? '通行' : '封闭'}</Tag>
      </div>
      <div className="micro-grid">
        <div>
          <span>遮阴率</span>
          <b>{e.shade}%</b>
        </div>
        <div>
          <span>等待</span>
          <b>{e.wait} 秒</b>
        </div>
        <div>
          <span>途经人数</span>
          <b>{count(total)}</b>
        </div>
      </div>
      <Slider
        label="调整路段遮阴"
        icon={Trees}
        min={0}
        max={100}
        value={e.shade}
        on={(shade) => change((old) => updateRoad(old, id, { shade }))}
        format={(n) => n + '%'}
      />
      <Switch
        label="仅允许走台阶"
        icon={Footprints}
        value={e.stairs}
        on={(stairs) => change((old) => updateRoad(old, id, { stairs }))}
      />
      <button
        className="outline"
        onClick={() => change((old) => updateRoad(old, id, { open: e.open ^ (1 << r.scene) }))}
      >
        <Construction />
        {open ? '关闭' : '开放'} · {SCENARIOS[r.scene]}
      </button>
    </>
  );
}
export function Detail() {
  const { c, pick: p, choose, dialog } = useWork();
  if (!p) return null;
  return (
    <aside className="inspector float" aria-label="选中要素详情">
      <div className="detail-head">
        <RecordGlyph value={p} />
        <div className="detail-name">
          <div className="over">
            {p.kind === 'area' ? '社区分析' : p.kind === 'site' ? '场馆分析' : '路段分析'}
            {p.kind === 'area' && c.net.areas[p.id].priority && <Tag tone="amber">优先</Tag>}
          </div>
          <h3 title={locName(c, p)}>{locName(c, p)}</h3>
        </div>
        <IconButton icon={LocateFixed} label="居中选中位置" action={() => choose(p, true)} />
        <IconButton icon={PencilLine} label="编辑选中要素" action={() => dialog('edit')} />
        <IconButton icon={X} label="关闭要素详情" action={() => choose(null)} />
      </div>
      <div className="detail-body">
        {p.kind === 'area' ? (
          <AreaDetails i={p.id} />
        ) : p.kind === 'site' ? (
          <SiteDetails j={p.id} />
        ) : (
          <RoadDetails id={p.id} />
        )}
      </div>
    </aside>
  );
}
