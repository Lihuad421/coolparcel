import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  BookOpen,
  Building2,
  Landmark,
  School,
  Store,
  Trees,
  Volleyball,
  X,
  Check,
  Sun,
  SunMedium,
  Construction,
  ChevronDown,
  MapPin,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import type { Alternative, Case, Kind, Pick } from './city';
import { active, selected } from './city';
import type { Matrix, Proposal, measure } from './bridge';
import type { Mode } from './cartography';

export type Page = 'map' | 'plans' | 'data' | 'report';
export type Dialog = 'save' | 'guide' | 'edit' | 'export' | 'load' | 'import' | 'licenses';
export type Work = {
  c: Case;
  m: Matrix;
  stats: ReturnType<typeof measure>;
  plans?: Proposal[];
  pick: Pick | null;
  to: number;
  alt: Alternative;
  mode: Mode;
  choose: (pick: Pick | null, focus?: boolean) => void;
  dest: (id: number) => void;
  alternative: (value: Alternative) => void;
  navigate: (page: Page) => void;
  dialog: (value: Dialog | null) => void;
  focus: { tick: number; target: Pick } | null;
  tool: (value: Mode) => void;
  change: (fn: (c: Case) => Case, notice?: string, after?: Pick | null) => boolean;
  say: (text: string) => void;
};
export const Workspace = createContext<Work | null>(null);
export function useWork(): Work {
  const w = useContext(Workspace);
  if (!w) throw Error('工作区未载入');
  return w;
}
export const scenes = [Sun, SunMedium, Construction];
export const symbols: Record<Kind, LucideIcon> = {
  book: BookOpen,
  school: School,
  gym: Volleyball,
  market: Store,
  park: Trees,
  hall: Building2,
  gallery: Landmark,
};
export function Brand() {
  return (
    <div className="brand">
      <svg width="34" height="34" viewBox="0 0 40 40" aria-hidden>
        <rect width="40" height="40" fill="#134f40" rx="11" />
        <path d="M5 27L20 35 35 27 20 19Z" fill="#daf794" />
        <path d="M5 20L20 28 35 20 20 12Z" fill="#79d4a4" stroke="#134f40" strokeWidth="2.5" />
        <path d="M5 13L20 21 35 13 20 5Z" fill="#fff" stroke="#134f40" strokeWidth="2.5" />
        <path d="M14 14Q15 9 26 10Q25 16 14 14" fill="#175e49" />
      </svg>
      <b>CoolParcel</b>
    </div>
  );
}
export function IconButton({
  icon: Icon,
  label,
  action,
  disabled = false,
  pressed,
  extra = '',
  children,
}: {
  icon: LucideIcon;
  label: string;
  action: () => void;
  disabled?: boolean;
  pressed?: boolean;
  extra?: string;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={'icon ' + extra}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={action}
    >
      <Icon />
      {children}
    </button>
  );
}
export function Modal({
  title,
  icon: Icon,
  children,
  wide = false,
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
  wide?: boolean;
}) {
  const el = useRef<HTMLDialogElement>(null),
    id = useId();
  const { dialog } = useWork();
  useEffect(() => {
    const d = el.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={wide ? 'wide' : ''}
      ref={el}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        dialog(null);
      }}
      onMouseDown={(e) => {
        if (e.target === el.current) {
          const b = el.current.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
            dialog(null);
        }
      }}
    >
      <div className="modal-title">
        <Icon />
        <h2 id={id}>{title}</h2>
        <IconButton label="关闭对话框" icon={X} action={() => dialog(null)} />
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
export function Tag({
  children,
  tone = 'green',
}: {
  children: ReactNode;
  tone?: 'amber' | 'green' | 'gray' | 'red' | 'blue';
}) {
  return <span className={'tag ' + tone}>{children}</span>;
}
export function SiteStatus({ j }: { j: number }) {
  const {
    c: { rules: r, net: n },
  } = useWork();
  const s = n.sites[j];
  if (!(s.open & (1 << r.scene))) return <Tag tone="red">情景关闭</Tag>;
  if (!s.price) return <Tag>现有</Tag>;
  if (selected(r, j))
    return (
      <Tag tone="blue">
        <Check />
        已选
      </Tag>
    );
  return <Tag tone="amber">候选</Tag>;
}
export function Switch({
  label,
  value,
  on,
  icon: Icon,
}: {
  label: string;
  value: boolean;
  on: (v: boolean) => void;
  icon?: LucideIcon;
}) {
  return (
    <button
      className="switch"
      type="button"
      role="switch"
      aria-checked={value}
      onClick={() => on(!value)}
    >
      {Icon && <Icon />}
      <span>{label}</span>
      <i />
    </button>
  );
}
export function Slider({
  label,
  icon: Icon,
  value,
  on,
  min,
  max,
  step = 1,
  format = String,
  hint,
}: {
  label: string;
  icon: LucideIcon;
  value: number;
  on: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (n: number) => string;
  hint?: string;
}) {
  const [draft, set] = useState<number | null>(null),
    current = draft ?? value;
  const dragging = useRef(false);
  const end = (event: React.SyntheticEvent<HTMLInputElement>) => {
    dragging.current = false;
    const next = Number(event.currentTarget.value);
    set(null);
    if (next !== value) on(next);
  };
  return (
    <label className="slider" title={hint}>
      <span>
        <Icon />
        {label}
        <strong>{format(current)}</strong>
      </span>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={format(current)}
        style={{ '--progress': ((current - min) / (max - min)) * 100 + '%' } as CSSProperties}
        min={min}
        max={max}
        step={step}
        value={current}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragging.current = true;
        }}
        onPointerUp={end}
        onPointerCancel={() => {
          set(null);
          dragging.current = false;
        }}
        onChange={(e) => (dragging.current ? set(+e.target.value) : on(+e.target.value))}
        onBlur={(e) => {
          if (dragging.current) end(e);
        }}
      />
    </label>
  );
}
export function Meter({ value, tone = '' }: { value: number; tone?: string }) {
  return (
    <span className={'meter ' + tone}>
      <i style={{ width: Math.max(0, Math.min(100, 100 * value)) + '%' }} />
    </span>
  );
}
export function Drop({
  label,
  children,
  on,
  value,
}: {
  label: string;
  children: ReactNode;
  on: (v: string) => void;
  value: string | number;
}) {
  return (
    <span className="drop">
      <select aria-label={label} value={value} onChange={(e) => on(e.target.value)}>
        {children}
      </select>
      <ChevronDown />
    </span>
  );
}
export function locName(c: Case, p: Pick) {
  return p.kind === 'area'
    ? c.net.areas[p.id].name
    : p.kind === 'site'
      ? c.net.sites[p.id].name
      : c.net.roads[p.id].name;
}
export function topChoice(c: Case, m: Matrix, i: number) {
  const list = m.pairs[i];
  if (!list) return [];
  return list
    .flatMap((p, j) => (p.best ? [j] : []))
    .sort(
      (a, b) =>
        list[b].assigned - list[a].assigned ||
        Number(active(c.net.sites[b], c.rules, b)) - Number(active(c.net.sites[a], c.rules, a)) ||
        list[a].best!.walk - list[b].best!.walk,
    );
}
export function RecordGlyph({ value }: { value: Pick }) {
  const { c } = useWork();
  const Icon =
    value.kind === 'site'
      ? symbols[c.net.sites[value.id].kind]
      : value.kind === 'area'
        ? UsersRound
        : MapPin;
  return (
    <span className={'glyph ' + value.kind}>
      <Icon />
    </span>
  );
}
