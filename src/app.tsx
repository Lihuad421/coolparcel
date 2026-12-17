import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState } from 'react';
import {
  BadgeHelp,
  BookOpenCheck,
  ChartNoAxesCombined,
  Check,
  Database,
  Download,
  FolderOpen,
  History,
  LoaderCircle,
  Map,
  Menu,
  Redo2,
  RotateCw,
  Save,
  Sparkles,
  TriangleAlert,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { type Case, type Pick, type Alternative } from './city';
import { estuary } from './estuary';
import { measure } from './bridge';
import { commit, back, forward, errorText, useSolver, type Timeline } from './session';
import {
  Workspace,
  Brand,
  IconButton,
  topChoice,
  type Dialog,
  type Page,
  type Work,
  useWork,
} from './ui';
import type { Mode } from './cartography';
import { Controls } from './Inspector';
import { MapStage } from './Map';
import { Compare } from './Compare';
import { Report } from './Report';
import { Data } from './Data';
import { Dialogs } from './Dialogs';

const nav = [
  ['map', '空间推演', Map],
  ['plans', '方案比选', ChartNoAxesCombined],
  ['data', '路网数据', Database],
  ['report', '评估报告', BookOpenCheck],
] as const;
const actions = [
  ['import', '导入路网', Upload],
  ['save', '保存快照', Save],
  ['load', '本机快照', History],
  ['export', '导出', Download],
  ['guide', '使用帮助', BadgeHelp],
] as const;
function Header({
  page,
  h,
  undo,
  redo,
}: {
  page: Page;
  h: Timeline;
  undo: () => void;
  redo: () => void;
}) {
  const { navigate, dialog } = useWork();
  const [menu, set] = useState(false);
  return (
    <header className="header">
      <Brand />
      <nav>
        {nav.map(([key, name, Icon]) => (
          <button
            key={key}
            aria-current={key === page ? 'page' : undefined}
            onClick={() => navigate(key)}
          >
            <Icon />
            {name}
          </button>
        ))}
      </nav>
      <div className="toolbar">
        <IconButton icon={Undo2} label="撤销" action={undo} disabled={!h.past.length} />
        <IconButton icon={Redo2} label="重做" action={redo} disabled={!h.future.length} />
        <i className="divider" />
        <div className="wide-actions">
          <IconButton icon={FolderOpen} label="导入路网" action={() => dialog('import')} />
          <IconButton icon={History} label="本机快照" action={() => dialog('load')} />
          <IconButton icon={Save} label="保存快照" action={() => dialog('save')} />
          <IconButton icon={BadgeHelp} label="使用帮助" action={() => dialog('guide')} />
          <button className="outline" onClick={() => dialog('export')}>
            <Download />
            导出
          </button>
        </div>
        <div
          className="compact-actions"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) set(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') set(false);
          }}
        >
          <IconButton label="项目菜单" icon={Menu} action={() => set(!menu)} pressed={menu} />
          {menu && (
            <div className="action-menu float">
              {actions.map(([key, label, Icon]) => (
                <button
                  key={key}
                  onClick={() => {
                    set(false);
                    dialog(key);
                  }}
                >
                  <Icon />
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        {page !== 'plans' && (
          <button className="primary optimize" onClick={() => navigate('plans')}>
            <Sparkles />
            优化选址
          </button>
        )}
      </div>
    </header>
  );
}
function valid(c: Case, p: Pick | null) {
  return p && (p.kind === 'area' ? c.net.areas : p.kind === 'site' ? c.net.sites : c.net.roads)[p.id]
    ? p
    : null;
}
function App() {
  const [history, setHistory] = useState<Timeline>(() => ({ past: [], present: estuary(), future: [] }));
  const [page, go] = useState<Page>('map'),
    [shown, dialog] = useState<Dialog | null>(null);
  const [mode, tool] = useState<Mode>('explore'),
    [panel, open] = useState(false);
  const [selection, setPick] = useState<Pick | null>({ kind: 'area', id: 8 });
  const [destination, dest] = useState(-1),
    [alt, alternative] = useState<Alternative>('best');
  const [focus, pin] = useState<Work['focus']>(null);
  const [notice, notify] = useState(''),
    timer = useRef(0);
  const { view, calculating, plans, error, retry } = useSolver(
    history.present,
    page === 'plans' || page === 'report',
  );
  const say = (message: string) => {
    window.clearTimeout(timer.current);
    notify(message);
    timer.current = window.setTimeout(() => notify(''), 3200);
  };
  const navigate = (p: Page) => {
    go(p);
    open(false);
    tool('explore');
  };
  function choose(pick: Pick | null, center = false) {
    setPick(pick);
    dest(-1);
    alternative('best');
    if (center && pick) {
      navigate('map');
      pin((old) => ({ target: pick, tick: (old?.tick ?? 0) + 1 }));
    }
  }
  function reset(next: Timeline) {
    if (next === history) return;
    setHistory(next);
    tool('explore');
    choose(null);
    pin(null);
    dialog(null);
  }
  function undo() {
    reset(back(history));
  }
  function redo() {
    reset(forward(history));
  }
  function change(fn: (old: Case) => Case, notice?: string, after?: Pick | null) {
    if (calculating) return false;
    try {
      const state = fn(history.present);
      setHistory(commit(history, state));
      if (after !== undefined) {
        choose(after);
        pin(null);
      }
      if (state.net.nodes !== history.present.net.nodes) navigate('map');
      if (notice) say(notice);
      return true;
    } catch (e) {
      say(errorText(e));
      return false;
    }
  }
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        shown ||
        e.isComposing ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]'))
      )
        return;
      if (e.key === 'Escape') {
        choose(null);
        open(false);
        tool('explore');
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        dialog('save');
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });
  useEffect(() => {
    if (!window.matchMedia('(max-width: 760px)').matches) return;
    setPick(null);
  }, []);
  const problem = error ? (
    <section className="problem" role="alert">
      <TriangleAlert />
      <div>
        <b>未能完成推演</b>
        <p>{error}</p>
      </div>
      {history.past.length > 0 && (
        <button className="outline" onClick={undo}>
          <Undo2 />
          撤销修改
        </button>
      )}
      <button className="primary" onClick={retry}>
        <RotateCw />
        重试
      </button>
      {page !== 'map' && (
        <button className="outline" onClick={() => navigate('map')}>
          回到地图
        </button>
      )}
    </section>
  ) : null;
  if (!view)
    return (
      <div className="boot">
        <Brand />
        {problem || (
          <div className="busy">
            <LoaderCircle className="spin" />
            加载本机计算内核…
          </div>
        )}
      </div>
    );
  const { state: c, matrix: m } = view,
    pick = valid(c, selection),
    stats = measure(c, m);
  const choices = pick?.kind === 'area' ? topChoice(c, m, pick.id) : [];
  const to = choices.includes(destination) ? destination : (choices[0] ?? -1);
  const context: Work = {
    c,
    m,
    stats,
    plans,
    pick,
    to,
    alt,
    mode,
    choose,
    dest,
    alternative,
    navigate,
    dialog,
    focus,
    tool,
    change,
    say,
  };
  return (
    <Workspace.Provider value={context}>
      <Header h={history} page={page} undo={undo} redo={redo} />
      <div className="content" aria-busy={calculating} inert={calculating}>
        {page === 'map' ? (
          <main className={'studio ' + (panel ? 'panel' : '')}>
            <Controls close={() => open(false)} />
            {panel && (
              <button className="backdrop" aria-label="关闭参数栏" onClick={() => open(false)} />
            )}
            <MapStage parameters={() => open(true)} />
          </main>
        ) : page === 'plans' ? (
          <Compare />
        ) : page === 'report' ? (
          <Report />
        ) : (
          <Data />
        )}
      </div>
      {shown && <Dialogs shown={shown} />}
      {calculating && !error && (
        <span className="calculating" role="status">
          <LoaderCircle className="spin" />
          更新路网分配
        </span>
      )}
      {problem}
      {notice && (
        <div className="toast" role="status">
          <Check />
          {notice}
          <IconButton label="关闭提示" icon={X} action={() => notify('')} />
        </div>
      )}
    </Workspace.Provider>
  );
}
createRoot(document.getElementById('app')!).render(<App />);
