import { useEffect, useState, type FormEvent } from 'react';
import {
  BadgeHelp,
  BookOpen,
  Check,
  ChevronRight,
  Database,
  Download,
  FileJson,
  FileSpreadsheet,
  FolderOpen,
  History,
  House,
  Map,
  MapPinCheck,
  Network,
  PencilLine,
  RotateCcw,
  Route,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  KINDS,
  SCENARIOS,
  HINTS,
  openAt,
  removeCandidate,
  updateSite,
  updateArea,
  updateRoad,
  type Kind,
  type Pick,
} from './city';
import { estuary } from './estuary';
import { allocations, MAX_BYTES, pack, planSheet, routes, unpack } from './exchange';
import { discard, download, errorText, restore, save, snapshots } from './session';
import { Drop, IconButton, Modal, Switch, Tag, scenes, useWork, type Dialog } from './ui';

function Field({
  name,
  label,
  value,
  min,
  max,
  unit,
}: {
  name: string;
  label: string;
  value: number;
  min: number;
  max: number;
  unit: string;
}) {
  return (
    <label className="field">
      {label}
      <span>
        <input required type="number" step={1} name={name} min={min} max={max} defaultValue={value} />
        <small>{unit}</small>
      </span>
    </label>
  );
}
function Edit({ p }: { p: Pick }) {
  const { c, change, dialog } = useWork(),
    n = c.net,
    i = p.id;
  const area = p.kind === 'area' ? n.areas[i] : undefined,
    site = p.kind === 'site' ? n.sites[i] : undefined,
    road = p.kind === 'road' ? n.roads[i] : undefined;
  const [kind, select] = useState<Kind>(site?.kind ?? 'hall');
  const [priority, prioritize] = useState(area?.priority ?? false);
  const [step, set] = useState(area?.stepFree ?? site?.stepFree ?? road?.stairs ?? false);
  const [open, enable] = useState(site?.open ?? road?.open ?? 7);
  const [remove, ask] = useState(false);
  const [failure, show] = useState('');
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const inputs = new FormData(e.currentTarget);
    const field = (name: string) => Number(inputs.get(name));
    const name = String(inputs.get('name')).trim();
    try {
      const next = area
        ? updateArea(c, i, {
            name,
            priority,
            stepFree: step,
            people: field('people'),
            speed: field('speed'),
          })
        : site
          ? updateSite(c, i, {
              name,
              kind,
              capacity: field('capacity'),
              open,
              stepFree: step,
              price: field('price'),
            })
          : updateRoad(c, i, {
              name,
              meters: field('meters'),
              wait: field('wait'),
              stairs: step,
              shade: field('shade'),
              open,
            });
      if (change(() => next, '要素已更新')) dialog(null);
    } catch (e) {
      show(errorText(e));
    }
  }
  return (
    <Modal title={'编辑' + (area ? '社区' : site ? '场馆' : '路段') + ' #' + (i + 1)} icon={PencilLine}>
      <form onSubmit={submit}>
        <label className="field">
          名称
          <input
            required
            type="text"
            name="name"
            maxLength={40}
            defaultValue={(area ?? site ?? road)!.name}
          />
        </label>
        {area && (
          <>
            <div className="form-grid">
              <Field label="需求人数" name="people" value={area.people} min={1} max={10000} unit="人" />
              <Field
                label="步行速度"
                name="speed"
                value={area.speed}
                min={40}
                max={220}
                unit="厘米/秒"
              />
            </div>
            <Switch label="重点社区" value={priority} on={prioritize} />
          </>
        )}
        {site && (
          <>
            <label className="field">
              场馆类别
              <Drop label="场馆类别" value={kind} on={(v) => select(v as Kind)}>
                {Object.entries(KINDS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Drop>
            </label>
            <div className="form-grid">
              <Field label="容量" name="capacity" value={site.capacity} min={1} max={40000} unit="人" />
              <Field
                label="建设成本 · 0 为现有"
                name="price"
                value={site.price}
                min={0}
                max={100}
                unit="点"
              />
            </div>
          </>
        )}
        {road && (
          <div className="form-grid">
            <Field label="长度" name="meters" value={road.meters} min={1} max={20000} unit="米" />
            <Field label="过街等待" name="wait" value={road.wait} min={0} max={300} unit="秒" />
            <Field label="遮阴率" name="shade" value={road.shade} min={0} max={100} unit="%" />
          </div>
        )}
        <Switch
          label={area ? '需要无台阶路线' : site ? '具备无台阶入口' : '含台阶'}
          value={step}
          on={set}
        />
        {!area && (
          <fieldset>
            <legend>开放情景</legend>
            {SCENARIOS.map((name, j) => (
              <label key={j}>
                <input
                  type="checkbox"
                  checked={openAt(open, j)}
                  onChange={() => enable(open ^ (1 << j))}
                />
                {name}
              </label>
            ))}
          </fieldset>
        )}
        {failure && (
          <p className="warning" role="alert">
            {failure}
          </p>
        )}
        <div className="form-actions">
          {!!site?.price && (
            <button
              className="danger"
              type="button"
              onClick={() => {
                if (!remove) {
                  ask(true);
                  return;
                }
                if (change((old) => removeCandidate(old, i), '已删除候选点', null)) dialog(null);
              }}
            >
              <Trash2 />
              {remove ? '确认删除' : '删除候选点'}
            </button>
          )}
          <button className="outline" type="button" onClick={() => dialog(null)}>
            取消
          </button>
          <button className="primary" type="submit">
            <Check />
            应用修改
          </button>
        </div>
      </form>
    </Modal>
  );
}
function Import() {
  const { c, dialog, change } = useWork();
  const [error, set] = useState('');
  const accept = async (file: File) => {
    try {
      if (file.size > MAX_BYTES) throw Error('文件上限为 3 MiB');
      const next = unpack(await file.text());
      if (change(() => next, '已打开 ' + next.net.name, null)) dialog(null);
    } catch (e) {
      set(errorText(e));
    }
  };
  return (
    <Modal title="导入路网" icon={Upload}>
      <p>
        选择包含节点、路段、社区和场馆的 CoolParcel
        GeoJSON。文件只在此设备解析。当前工作区可通过撤销恢复。
      </p>
      <label className="file-box">
        <FileJson />
        <b>选择本机 GeoJSON</b>
        <span>版本 1 · 最大 3 MiB</span>
        <input
          aria-label="选择 GeoJSON 文件"
          type="file"
          accept=".geojson,.json"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void accept(f);
          }}
        />
      </label>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      <button
        className="command"
        onClick={() =>
          download(
            'coolparcel-template.geojson',
            JSON.stringify(pack(estuary())),
            'application/geo+json',
          )
        }
      >
        <Download />
        <span>
          下载示例路网模板<small>使用层内连续编号和道路端点建立拓扑</small>
        </span>
        <ChevronRight />
      </button>
      <button
        className="command"
        onClick={() => {
          if (change(() => estuary(), '已载入虚构示例', { kind: 'area', id: 8 })) dialog(null);
        }}
      >
        <RotateCcw />
        <span>
          重新载入示例城区<small>当前工作区 · {c.net.name}</small>
        </span>
        <ChevronRight />
      </button>
    </Modal>
  );
}
function Export() {
  const { c, m, plans, dialog, say } = useWork();
  function write(name: string, content: string, json: boolean) {
    download(
      'coolparcel-' + name + (json ? '.geojson' : '.csv'),
      content,
      json ? 'application/geo+json' : 'text/csv;charset=utf-8',
    );
    say('已生成下载文件');
    dialog(null);
  }
  return (
    <Modal title="导出项目数据" icon={Download}>
      <p>路网项目可完整恢复设置。其他导出供制图或分析使用，可能包含社区位置和分组人数。</p>
      <button className="command" onClick={() => write('project', JSON.stringify(pack(c)), true)}>
        <Database />
        <span>
          路网项目 · GeoJSON<small>拓扑、供需、情景、预算和当前选址</small>
        </span>
        <Download />
      </button>
      <button className="command" onClick={() => write('routes', JSON.stringify(routes(c, m)), true)}>
        <Route />
        <span>
          已分配路线 · GeoJSON<small>每个分配对的几何路径、人数和耗时</small>
        </span>
        <Download />
      </button>
      <button className="command" onClick={() => write('allocations', allocations(c, m), false)}>
        <FileSpreadsheet />
        <span>
          分配明细 · CSV<small>汇总所有分配及未满足需求</small>
        </span>
        <Download />
      </button>
      {plans && (
        <button className="command" onClick={() => write('portfolios', planSheet(c, plans), false)}>
          <MapPinCheck />
          <span>
            方案比选 · CSV<small>预算内全部组合及跨情景评分</small>
          </span>
          <Download />
        </button>
      )}
    </Modal>
  );
}
function SaveDialog() {
  const { c, dialog, say } = useWork();
  const [name, set] = useState(c.net.name + ' · ' + SCENARIOS[c.rules.scene]);
  const [error, show] = useState(''),
    [busy, lock] = useState(false);
  return (
    <Modal icon={Save} title="保存快照">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          lock(true);
          try {
            await save(c, name);
            dialog(null);
            say('已保存到本机快照库');
          } catch {
            show('本机存储不可用或空间不足，请改用导出路网项目。');
            lock(false);
          }
        }}
      >
        <label className="field">
          快照名称
          <input
            autoFocus
            type="text"
            required
            maxLength={54}
            value={name}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <p>
          每次保存会生成独立副本。快照位于此浏览器的 IndexedDB
          中。清理站点数据或更换设备前，请导出路网项目留存。
        </p>
        {error && <p className="warning">{error}</p>}
        <div className="form-actions">
          <button type="button" className="outline" onClick={() => dialog('load')}>
            <History />
            浏览快照
          </button>
          <button className="primary" disabled={busy || !name.trim()} type="submit">
            <Save />
            保存快照
          </button>
        </div>
      </form>
    </Modal>
  );
}
function Load() {
  const { change, dialog } = useWork();
  const [list, set] = useState<Awaited<ReturnType<typeof snapshots>>>([]);
  const [error, show] = useState(''),
    [ask, confirm] = useState(-1);
  const update = () =>
    snapshots()
      .then(set)
      .catch(() => show('本机存储不可用，可从 GeoJSON 导入项目。'));
  useEffect(() => {
    void update();
  }, []);
  return (
    <Modal title="本机快照" icon={History}>
      {list.length === 0 && !error && <p>这里还没有快照。保存后可用它对照不同的推演参数。</p>}
      {error && <p className="warning">{error}</p>}
      {list.map((s) => (
        <div key={s.id} className="snapshot">
          <button
            className="command"
            onClick={async () => {
              try {
                const next = await restore(s.id);
                if (change(() => next, '已恢复该快照', null)) dialog(null);
              } catch (e) {
                show(errorText(e));
              }
            }}
          >
            <Map />
            <span>
              {s.label}
              <small>{new Date(s.time).toLocaleString('zh-CN')}</small>
            </span>
          </button>
          {ask === s.id ? (
            <button
              className="danger"
              onClick={async () => {
                try {
                  await discard(s.id);
                  confirm(-1);
                  await update();
                } catch (e) {
                  show(errorText(e));
                }
              }}
            >
              确认删除
            </button>
          ) : (
            <IconButton label={'删除快照 ' + s.label} icon={Trash2} action={() => confirm(s.id)} />
          )}
        </div>
      ))}
      <div className="form-actions">
        <button className="outline" onClick={() => dialog('import')}>
          <FolderOpen />
          导入路网
        </button>
        <button className="primary" onClick={() => dialog('save')}>
          <Save />
          保存当前方案
        </button>
      </div>
    </Modal>
  );
}
function Guide() {
  const { dialog } = useWork();
  return (
    <Modal wide title="使用与计算方法" icon={BadgeHelp}>
      <div className="guide">
        <div className="eyebrow">
          <Network />
          CoolParcel · 0.1.0 <Tag>本机计算</Tag>
        </div>
        <p>
          试着选中一个社区，在卡片中切换可达场馆或走法。用地图左侧的图钉添加场馆，用路障按钮改动路段。滚轮缩放，拖动平移。按
          Esc 退出工具，Ctrl / ⌘ + Z 撤销。用快照或导出保存工作。
        </p>
        <h3>
          <House />
          点位与覆盖率
        </h3>
        <p>
          社区点颜色表示已分配人数占需求的比例。绿色表示全部覆盖，橙色表示 50% 到不足 100%，红色表示低于
          50%。深色图标为现有场馆，带勾的是已选新场馆，灰色表示情景关闭。实线为选中走法，虚线为其他分流路线。人流图按该段分配人数缩放线宽。
        </p>
        <h3>
          <Route />
          步行与日晒负担
        </h3>
        <p>
          每段耗时为按社区步速计算的步行秒数向上取整，加上过街等待。日晒负担等于耗时乘以 (1 − 0.8 ×
          遮阴比例)，再乘情景系数并向上取整。两项均需满足上限。综合路线按照设定的遮阴权重权衡这两个值。
        </p>
        {SCENARIOS.map((s, i) => {
          const Icon = scenes[i];
          return (
            <p className="guide-scene" key={i}>
              <Icon />
              <b>{s}</b>
              {HINTS[i]}
            </p>
          );
        })}
        <p>示例检修情景封闭云帆桥和双榕桥，金榕体育馆暂停开放。导入文件可各自指定情景开关。</p>
        <h3>
          <MapPinCheck />
          容量与选址
        </h3>
        <p>
          社区需求可以分流。先最大化总覆盖，可选地在同样覆盖下优先服务重点社区，再降低所有分配的综合出行成本。对预算内每个组合分别计算三个情景，按最低总覆盖、最低重点覆盖（开关开启时）、三情景覆盖之和、较少建设点数、较低总出行成本、组合编号排序。每个情景独立分配。
        </p>
        <p>
          虚构示例仅为演示，建筑和绿化只作底图。日晒负担未经气象和人体数据校准，不能作为户外活动安全阈值。模型也未考虑排队、实时拥堵或个体差异。
        </p>
        <button className="link" onClick={() => dialog('licenses')}>
          <BookOpen />
          开源许可及第三方声明
        </button>
      </div>
    </Modal>
  );
}
export function Dialogs({ shown }: { shown: Dialog }) {
  const { pick } = useWork();
  switch (shown) {
    case 'import':
      return <Import />;
    case 'export':
      return <Export />;
    case 'edit':
      return pick ? <Edit p={pick} /> : null;
    case 'save':
      return <SaveDialog />;
    case 'load':
      return <Load />;
    case 'guide':
      return <Guide />;
    case 'licenses':
      return (
        <Modal wide title="开源许可" icon={BookOpen}>
          <pre>{(document.getElementById('licenses') as HTMLTemplateElement).content.textContent}</pre>
        </Modal>
      );
  }
}
