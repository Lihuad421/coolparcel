import {
  ArrowRight,
  BookOpenCheck,
  Clock3,
  Download,
  Leaf,
  MapPin,
  Printer,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { SCENARIOS, count, duration, percent, price } from './city';
import { names, worst } from './exchange';
import { Tag, scenes, useWork } from './ui';
import { Busy } from './Compare';
import { ScenePicker } from './Inspector';
export function Report() {
  const { c, m, stats, plans, choose, dialog } = useWork(),
    { net: n, rules: r } = c;
  if (!plans) return <Busy />;
  const proposal = plans.find((p) => p.mask === r.selected)!,
    base = plans.find((p) => p.mask === 0)!;
  const { now, before } = m,
    gap = stats.areas
      .map((a, i) => ({ ...a, i }))
      .filter((a) => a.gap > 0)
      .sort((a, b) => b.gap - a.gap);
  const mean = (sec: number, people: number) => (people ? duration(Math.round(sec / people)) : '—');
  const kpis = [
    [Users, '覆盖人数', count(now.covered), count(before.covered)],
    [
      ShieldCheck,
      '重点社区覆盖率',
      percent(now.priority, stats.priority),
      percent(before.priority, stats.priority),
    ],
    [Clock3, '已覆盖人均步行', mean(now.seconds, now.covered), mean(before.seconds, before.covered)],
    [Leaf, '人均日晒负担', mean(now.exposure, now.covered), mean(before.exposure, before.covered)],
  ] as const;
  return (
    <main className="page report">
      <div className="page-inner">
        <div className="page-heading">
          <div>
            <div className="eyebrow">
              <BookOpenCheck />
              CoolParcel · 可达性评估
            </div>
            <h1>{n.name}</h1>
          </div>
          <div className="actions">
            <button className="outline" onClick={() => dialog('export')}>
              <Download />
              导出明细
            </button>
            <button className="primary" onClick={() => window.print()}>
              <Printer />
              打印 / PDF
            </button>
          </div>
        </div>
        <section className="report-banner">
          <div className="split">
            <Tag tone={n.synthetic ? 'amber' : 'gray'}>{n.synthetic ? '虚构示例' : '导入路网'}</Tag>
            <ScenePicker />
          </div>
          <h2>
            {SCENARIOS[r.scene]}下，覆盖 {percent(now.covered, stats.total)} 的需求
          </h2>
          <p>
            当前建设方案为<b>{names(n, r.selected)}</b>，使用 {price(n.sites, r)} / {r.budget}{' '}
            点。相较只用现有场馆，当前情景新增覆盖 {count(now.covered - before.covered)} 人。
            三个情景均可保障的最低覆盖人数为 {count(worst(proposal))} 人，预算内最高可达{' '}
            {count(worst(plans[0]))} 人。
          </p>
          <p>
            步行上限 {duration(r.walk)} · 日晒负担上限 {duration(r.sun)} · 遮阴权重 {r.weight}% ·
            重点社区优先{r.prioritize ? '开启' : '关闭'} · 需求总计 {count(stats.total)} 人
          </p>
        </section>
        <div className="kpi-row">
          {kpis.map(([Icon, label, current, baseline]) => (
            <article key={label} className="card">
              <div>
                <Icon />
                {label}
              </div>
              <b>{current}</b>
              <small>仅现有场馆　{baseline}</small>
            </article>
          ))}
        </div>
        <article className="card table-card">
          <div className="table-head">
            <h2>跨情景检验</h2>
            <Tag>
              当前排名 #{plans.indexOf(proposal) + 1} / {plans.length}
            </Tag>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>情景</th>
                  <th>现状覆盖</th>
                  <th>方案覆盖</th>
                  <th>增量</th>
                  <th>覆盖率</th>
                  <th>重点社区</th>
                  <th>剩余需求</th>
                </tr>
              </thead>
              <tbody>
                {proposal.scores.map((s, i) => {
                  const Icon = scenes[i],
                    b = base.scores[i];
                  return (
                    <tr key={i} className={i === r.scene ? 'active' : ''}>
                      <td>
                        <Icon />
                        {SCENARIOS[i]}
                      </td>
                      <td>{count(b.covered)}</td>
                      <td>{count(s.covered)}</td>
                      <td>+{count(s.covered - b.covered)}</td>
                      <td>{percent(s.covered, stats.total)}</td>
                      <td>{percent(s.priority, stats.priority)}</td>
                      <td>{count(stats.total - s.covered)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </article>
        <article className="card table-card">
          <div className="table-head">
            <h2>
              <MapPin />
              {SCENARIOS[r.scene]} · 未覆盖需求
            </h2>
            <Tag tone={gap.length ? 'amber' : 'green'}>{gap.length} 个社区</Tag>
          </div>
          {gap.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>社区</th>
                    <th>总需求</th>
                    <th>已覆盖</th>
                    <th>缺口</th>
                    <th>直接约束</th>
                    <th>下一步试验</th>
                  </tr>
                </thead>
                <tbody>
                  {gap.map((a) => (
                    <tr key={a.i}>
                      <td>
                        <button className="link" onClick={() => choose({ kind: 'area', id: a.i }, true)}>
                          {n.areas[a.i].name}
                          <ArrowRight />
                        </button>
                      </td>
                      <td>{count(n.areas[a.i].people)}</td>
                      <td>{count(a.served)}</td>
                      <td>{count(a.gap)}</td>
                      <td>{a.reason}</td>
                      <td>
                        {a.reason.includes('容量')
                          ? '尝试提高可达场馆容量'
                          : a.reason.includes('日晒')
                            ? '提高沿线遮阴率再比较'
                            : '检查通行限制和备选场馆'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>当前情景所有社区均已覆盖。</p>
          )}
        </article>
        <footer className="notes">
          CoolParcel v0.1 ·
          本报告基于分组静态分配。日晒负担是用于比较方案的示意指标，未经实地校准，不可作为公共安全决策或个人出行建议。各情景独立分配，获得服务的人群可能不同。
          {n.synthetic && '所有地名、路网、需求及设施均为模拟数据。'}
        </footer>
      </div>
    </main>
  );
}
