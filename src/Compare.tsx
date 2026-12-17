import { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  GitCompareArrows,
  Info,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Trophy,
  Wallet,
} from 'lucide-react';
import { SCENARIOS, count, percent, setRules, clamp } from './city';
import type { Proposal } from './bridge';
import { names, worst, planSheet } from './exchange';
import { download } from './session';
import { IconButton, Tag, scenes, useWork } from './ui';

export function Busy() {
  return (
    <div className="busy" role="status">
      <LoaderCircle className="spin" />
      正在枚举预算内的组合，逐一检验 3 种情景…
    </div>
  );
}

export function Pager({
  total,
  page,
  limit,
  set,
}: {
  total: number;
  page: number;
  limit: number;
  set: (p: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="pager">
      <span>共 {count(total)} 项</span>
      <IconButton icon={ChevronLeft} label="上一页" disabled={page === 0} action={() => set(page - 1)} />
      {page + 1} / {pages}
      <IconButton
        icon={ChevronRight}
        label="下一页"
        disabled={page >= pages - 1}
        action={() => set(page + 1)}
      />
    </div>
  );
}

function Frontier({
  items,
  index,
  inspect,
}: {
  items: Proposal[];
  index: number;
  inspect: (i: number) => void;
}) {
  const { c, stats } = useWork();
  const chosen = items[index];
  const min = Math.min(...items.map(worst)),
    max = worst(items[0]);
  const span = Math.max(max - min, 1);
  const lo = Math.max(0, min - 0.12 * span),
    hi = max + span * 0.12;
  const cost = Math.max(1, c.rules.budget);
  const x = (p: Proposal) => (p.price / cost) * 100,
    y = (p: Proposal) => (1 - (worst(p) - lo) / (hi - lo)) * 100;
  let best = -1;
  const frontier = [...items]
    .sort((a, b) => a.price - b.price || worst(b) - worst(a))
    .filter((p) => {
      if (worst(p) <= best) return false;
      best = worst(p);
      return true;
    });
  const path = frontier.map((p, i) => (i ? 'L' : 'M') + x(p) + ',' + y(p)).join(' ');
  const [hover, set] = useState<number | null>(null);
  const focus = items[hover ?? index] ?? chosen;
  return (
    <article className="card portfolio-chart">
      <header>
        <div>
          <h2>建设成本与最差情景</h2>
          <p>纵轴为三个情景中最低的覆盖人数</p>
        </div>
        <Tag tone="gray">全部 {items.length} 组</Tag>
      </header>
      <div className="plot" onMouseLeave={() => set(null)}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="gridline" style={{ top: i * 25 + '%' }}>
            <span>{count(Math.round(hi - ((hi - lo) * i) / 4))}</span>
          </div>
        ))}
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="tick" style={{ left: i * 25 + '%' }}>
            {Math.round((i * cost) / 4)}
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <path
            d={path}
            fill="none"
            stroke="#339b78"
            strokeWidth="2"
            strokeDasharray="5 4"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {items.map((p, i) => (
          <button
            key={p.mask}
            className={
              'point ' +
              (i === index
                ? 'chosen'
                : p.mask === c.rules.selected
                  ? 'current'
                  : frontier.includes(p)
                    ? 'optimal'
                    : '')
            }
            style={{ left: x(p) + '%', top: y(p) + '%' }}
            aria-label={`方案 ${i + 1} · ${p.price} 点 · 最低覆盖 ${worst(p)} 人`}
            onMouseEnter={() => set(i)}
            onClick={() => inspect(i)}
          />
        ))}
        {hover !== null && (
          <div
            className="plot-info"
            style={{ left: clamp(x(focus), 19, 81) + '%', top: y(focus) + '%' }}
          >
            #{hover + 1} · {focus.price} 点 · {percent(worst(focus), stats.total)}
          </div>
        )}
      </div>
      <div className="plot-key">
        <span>
          <i />
          成本效率边界
        </span>
        <span>
          <i />
          当前应用
        </span>
        <span>
          <i />
          正在查看
        </span>
        <small>建设点数 →</small>
      </div>
    </article>
  );
}
export function Compare() {
  const { c, plans, stats, navigate, change, dialog } = useWork();
  const [mask, select] = useState<number | null>(null);
  const [cursor, set] = useState(0);
  if (!plans) return <Busy />;
  const index = Math.max(
    0,
    plans.findIndex((p) => p.mask === mask),
  );
  const proposal = plans[index],
    base = plans.find((p) => p.mask === 0)!,
    current = plans.find((p) => p.mask === c.rules.selected)!;
  const selected = proposal.mask === current.mask;
  const diff = worst(proposal) - worst(current);
  const size = 10,
    page = Math.min(cursor, Math.floor((plans.length - 1) / size));
  const inspect = (i: number) => {
    select(plans[i].mask);
    set(Math.floor(i / size));
  };
  const apply = (p: Proposal) => {
    if (change((old) => setRules(old, { selected: p.mask }), '该组合已应用至三个情景', null))
      navigate('map');
  };
  return (
    <main className="page">
      <div className="page-inner">
        <div className="page-heading">
          <div>
            <div className="eyebrow">
              <GitCompareArrows />
              {c.net.name} · 选址实验
            </div>
            <h1>方案比选</h1>
          </div>
          <div className="actions">
            <button className="outline" onClick={() => navigate('map')}>
              <ArrowLeft />
              回到地图
            </button>
            <button
              className="outline"
              onClick={() =>
                download('coolparcel-portfolios.csv', planSheet(c, plans), 'text/csv;charset=utf-8')
              }
            >
              <Download />
              导出组合
            </button>
          </div>
        </div>
        <div className="ribbon">
          <ShieldCheck />
          <span>
            用 <b>{c.rules.budget}</b> 点预算，最多新增 <b>{c.rules.limit}</b>{' '}
            处。优先提高最差情景覆盖人数{c.rules.prioritize ? '，再比较重点社区保障' : '，再比较总覆盖'}
            。
          </span>
          <button className="link" onClick={() => dialog('guide')}>
            <Info />
            排序方法
          </button>
        </div>
        <div className="compare-grid">
          <Frontier items={plans} index={index} inspect={inspect} />
          <article className="card plan-details">
            <div className="split">
              <div className="over">
                <Trophy />
                {index === 0 ? '推荐组合' : '备选组合'} · #{index + 1}
              </div>
              <Tag tone="blue">
                <Wallet />
                {proposal.price} 点
              </Tag>
            </div>
            <h2>{names(c.net, proposal.mask)}</h2>
            <div className="plan-gain">
              <b>{percent(worst(proposal), stats.total)}</b>
              <span>
                最差覆盖率 · 较当前 {diff >= 0 ? '+' : ''}
                {count(diff)} 人
              </span>
            </div>
            {SCENARIOS.map((label, i) => {
              const Icon = scenes[i],
                people = proposal.scores[i].covered,
                denom = stats.total;
              return (
                <div key={label} className="scene-row">
                  <Icon />
                  {label}
                  <span className="dual-bar">
                    <i style={{ width: (people / denom) * 100 + '%' }} />
                    <i style={{ width: (base.scores[i].covered / denom) * 100 + '%' }} />
                  </span>
                  <b>{count(people)}</b>
                </div>
              );
            })}
            <div className="mini-key">
              <span />
              正在查看
              <span />
              只用现有场馆
            </div>
            <button className="primary" onClick={() => (selected ? navigate('map') : apply(proposal))}>
              {selected ? (
                <>
                  <Check />
                  已应用 · 在地图查看
                </>
              ) : (
                <>
                  <Sparkles />
                  应用方案
                  <ArrowRight />
                </>
              )}
            </button>
          </article>
        </div>
        <article className="card table-card">
          <div className="table-head">
            <h2>
              <ClipboardCheck />
              组合明细
            </h2>
            <button className="link" onClick={() => inspect(plans.indexOf(current))}>
              定位当前方案
            </button>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>排名</th>
                  <th>新增场馆</th>
                  <th>点数</th>
                  {SCENARIOS.map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                  <th>重点社区最低覆盖率</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {plans.slice(page * size, (page + 1) * size).map((p, k) => {
                  const rank = page * size + k;
                  return (
                    <tr className={p === proposal ? 'active' : ''} key={p.mask}>
                      <td>#{rank + 1}</td>
                      <td>
                        <button className="text-button" onClick={() => inspect(rank)}>
                          {names(c.net, p.mask)}
                          {p === current && <Tag>当前</Tag>}
                        </button>
                      </td>
                      <td>{p.price}</td>
                      {p.scores.map((s, i) => (
                        <td key={i}>{percent(s.covered, stats.total)}</td>
                      ))}
                      <td>{percent(Math.min(...p.scores.map((s) => s.priority)), stats.priority)}</td>
                      <td>
                        <button
                          className="link"
                          onClick={() => {
                            inspect(rank);
                            document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                        >
                          比选
                          <ArrowRight />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pager total={plans.length} page={page} limit={size} set={set} />
        </article>
      </div>
    </main>
  );
}
