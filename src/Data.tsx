import { useState } from 'react';
import {
  Accessibility,
  ArrowUpRight,
  Building2,
  Check,
  Construction,
  Database,
  Download,
  MapPin,
  Minus,
  PencilLine,
  Plus,
  Route,
  Search,
  Upload,
  Users,
} from 'lucide-react';
import { KINDS, SCENARIOS, count, openAt, percent, selected, toggle, type Pick } from './city';
import { IconButton, Tag, Meter, Drop, RecordGlyph, SiteStatus, useWork } from './ui';
import { Pager } from './Compare';
import { ScenePicker } from './Inspector';

const choices = [
  ['area', '社区需求', Users],
  ['site', '场馆资源', Building2],
  ['road', '步行路段', Route],
] as const;
const filters = {
  area: [
    ['all', '全部社区'],
    ['gap', '存在缺口'],
    ['priority', '重点社区'],
    ['step', '需无台阶路线'],
  ],
  site: [
    ['all', '全部场馆'],
    ['future', '候选场馆'],
    ['selected', '已选场馆'],
    ['full', '容量已满'],
    ['closed', '当前关闭'],
  ],
  road: [
    ['all', '全部路段'],
    ['closed', '禁止通行'],
    ['exposed', '遮阴低于 30%'],
    ['step', '含台阶'],
    ['bridge', '桥梁'],
  ],
};
const headers = {
  area: ['社区', '需求', '已分配', '步速', '覆盖率', '剩余需求', '主要原因'],
  site: ['场馆', '状态', '类别', '已用 / 容量', '无台阶', '建设点数', '方案'],
  road: ['道路', '编号', '长度', '遮阴率', '路口等待', '台阶', '情景通行'],
};
function Row({ record: p }: { record: Pick }) {
  const { c, choose, dialog, stats, change } = useWork(),
    { net: n, rules: r } = c,
    i = p.id;
  const a = n.areas[i],
    e = n.roads[i],
    s = n.sites[i],
    info = stats.areas[i];
  const show = () => choose(p, true);
  return (
    <tr>
      <td>
        <button className="text-button" onClick={show}>
          <RecordGlyph value={p} />
          {p.kind === 'area' ? a.name : p.kind === 'site' ? s.name : e.name}
          {p.kind === 'area' && a.priority && <Tag tone="amber">优先</Tag>}
          {p.kind === 'area' && a.stepFree && <Accessibility aria-label="需要无台阶路线" />}
        </button>
      </td>
      {p.kind === 'area' ? (
        <>
          <td>{count(a.people)}</td>
          <td>{count(info.served)}</td>
          <td>{(a.speed / 100).toFixed(2)} m/s</td>
          <td>
            <div className="inline-bar">
              <Meter value={info.rate} tone={info.gap ? 'amber' : ''} />
              {percent(info.served, a.people)}
            </div>
          </td>
          <td>{count(info.gap)}</td>
          <td>
            <Tag tone={info.gap ? 'amber' : 'green'}>{info.reason}</Tag>
          </td>
        </>
      ) : p.kind === 'site' ? (
        <>
          <td>
            <SiteStatus j={i} />
          </td>
          <td>{KINDS[s.kind]}</td>
          <td>
            <div className="inline-bar">
              <Meter
                value={stats.used[i] / s.capacity}
                tone={stats.used[i] === s.capacity ? 'amber' : ''}
              />
              {count(stats.used[i])} / {count(s.capacity)}
            </div>
          </td>
          <td>{s.stepFree ? <Check aria-label="是" /> : '否'}</td>
          <td>{s.price || '—'}</td>
          <td>
            {s.price ? (
              <button
                disabled={!s.open}
                className="link"
                onClick={() => change((old) => toggle(old, i))}
              >
                {selected(r, i) ? (
                  <>
                    <Minus />
                    移除
                  </>
                ) : (
                  <>
                    <Plus />
                    纳入
                  </>
                )}
              </button>
            ) : (
              '现有'
            )}
          </td>
        </>
      ) : (
        <>
          <td>#{i + 1}</td>
          <td>{count(e.meters)} m</td>
          <td>
            <div className="inline-bar">
              <Meter value={e.shade / 100} tone={e.shade < 30 ? 'amber' : ''} />
              {e.shade}%
            </div>
          </td>
          <td>{e.wait} 秒</td>
          <td>{e.stairs ? '有' : '无'}</td>
          <td>
            {openAt(e.open, r.scene) ? (
              <Tag>通行</Tag>
            ) : (
              <Tag tone="red">
                <Construction />
                封闭
              </Tag>
            )}
          </td>
        </>
      )}
      <td>
        <div className="actions">
          <IconButton
            label={'编辑第 ' + (p.id + 1) + ' 项'}
            icon={PencilLine}
            action={() => {
              choose(p);
              dialog('edit');
            }}
          />
          <IconButton label={'在地图定位第 ' + (p.id + 1) + ' 项'} icon={ArrowUpRight} action={show} />
        </div>
      </td>
    </tr>
  );
}
export function Data() {
  const { c, stats, dialog } = useWork(),
    { net: n, rules: r } = c;
  const [mode, switchMode] = useState<Pick['kind']>('area');
  const [query, search] = useState(''),
    [filter, setFilter] = useState('all');
  const [page, current] = useState(0);
  const list = mode === 'area' ? n.areas : mode === 'road' ? n.roads : n.sites;
  const results = list
    .map((v, i) => ({ v, i }))
    .filter(({ v, i }) => {
      if (
        query &&
        !(v.name + ' #' + (i + 1)).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
      )
        return false;
      switch (filter) {
        case 'gap':
          return stats.areas[i].gap > 0;
        case 'priority':
          return n.areas[i].priority;
        case 'step':
          return mode === 'area' ? n.areas[i].stepFree : n.roads[i].stairs;
        case 'future':
          return n.sites[i].price > 0;
        case 'selected':
          return selected(r, i);
        case 'full':
          return stats.used[i] === n.sites[i].capacity;
        case 'closed':
          return !openAt((mode === 'site' ? n.sites : n.roads)[i].open, r.scene);
        case 'exposed':
          return n.roads[i].shade < 30;
        case 'bridge':
          return n.roads[i].type === 'bridge';
        default:
          return true;
      }
    });
  const size = 15,
    position = Math.max(0, Math.min(page, Math.ceil(results.length / size) - 1));
  return (
    <main className="page">
      <div className="page-inner">
        <div className="page-heading">
          <div>
            <div className="eyebrow">
              <Database />
              {n.name} · {SCENARIOS[r.scene]}
            </div>
            <h1>路网数据</h1>
          </div>
          <div className="actions">
            <button className="outline" onClick={() => dialog('import')}>
              <Upload />
              导入路网
            </button>
            <button className="primary" onClick={() => dialog('export')}>
              <Download />
              导出
            </button>
          </div>
        </div>
        <div className="ribbon">
          <MapPin />
          <span>
            {n.nodes.length} 个路口 · {n.roads.length} 条双向路段 ·{' '}
            {n.sites.filter((s) => s.price).length} 个候选点
          </span>
          <ScenePicker />
        </div>
        <article className="card table-card">
          <div className="table-head">
            <div className="data-tabs">
              {choices.map(([id, name, Icon]) => (
                <button
                  key={id}
                  aria-pressed={id === mode}
                  onClick={() => {
                    switchMode(id);
                    setFilter('all');
                    current(0);
                    search('');
                  }}
                >
                  <Icon />
                  {name}
                  <small>{(id === 'site' ? n.sites : id === 'road' ? n.roads : n.areas).length}</small>
                </button>
              ))}
            </div>
            <div className="dataset-filter">
              <label className="query">
                <Search />
                <input
                  aria-label="搜索数据"
                  type="search"
                  placeholder="搜索名称或 #编号"
                  value={query}
                  onChange={(e) => {
                    search(e.target.value);
                    current(0);
                  }}
                />
              </label>
              <Drop
                label="筛选记录"
                value={filter}
                on={(v) => {
                  setFilter(v);
                  current(0);
                }}
              >
                {filters[mode].map(([v, name]) => (
                  <option key={v} value={v}>
                    {name}
                  </option>
                ))}
              </Drop>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {headers[mode].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {results.slice(position * size, (position + 1) * size).map(({ i }) => (
                  <Row key={mode + i} record={{ kind: mode, id: i }} />
                ))}
                {!results.length && (
                  <tr>
                    <td colSpan={8}>未找到符合筛选条件的记录</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <Pager total={results.length} limit={size} page={position} set={current} />
        </article>
      </div>
    </main>
  );
}
