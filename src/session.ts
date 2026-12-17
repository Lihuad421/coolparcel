import { useEffect, useState } from 'react';
import type { Case } from './city';
import { ensure, validate } from './city';
import type { Matrix, Proposal, ScenarioRequest, ScenarioResponse } from './bridge';
import { pack, unpack } from './exchange';

declare const CITY_WORKER: string;

export type Snapshot = { id: number; label: string; time: number; payload: string };
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('coolparcel-portfolio', 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore('cases', { keyPath: 'id', autoIncrement: true });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(Error('存档库升级受阻，请关闭其他版本'));
  });
}
async function query<T>(
  write: boolean,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('cases', write ? 'readwrite' : 'readonly');
      const req = operation(tx.objectStore('cases'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error || Error('保存失败'));
      tx.onerror = () => reject(tx.error || Error('本机存储不可用'));
    });
  } finally {
    db.close();
  }
}
export function save(c: Case, label: string) {
  ensure(label.trim() && label.length <= 54, '快照名称需要 1 至 54 个字符');
  const payload = JSON.stringify(pack(c));
  return query(true, (store) => store.add({ label: label.trim(), time: Date.now(), payload }));
}
export async function snapshots(): Promise<Omit<Snapshot, 'payload'>[]> {
  const all: Snapshot[] = await query(false, (store) => store.getAll());
  return all.map(({ id, label, time }) => ({ id, label, time })).reverse();
}
export async function restore(id: number) {
  const saved: Snapshot | undefined = await query(false, (store) => store.get(id));
  ensure(saved, '该快照已被其他窗口移除');
  return unpack(saved.payload);
}
export function discard(id: number) {
  return query(true, (store) => store.delete(id));
}
export function errorText(e: unknown) {
  return e instanceof Error ? e.message : '操作未完成，请检查工作区';
}

export type Timeline = { past: Case[]; present: Case; future: Case[] };
export function commit(t: Timeline, c: Case): Timeline {
  if (c === t.present) return t;
  return { past: [...t.past.slice(-39), t.present], present: validate(c), future: [] };
}
export function back(t: Timeline): Timeline {
  if (!t.past.length) return t;
  return {
    past: t.past.slice(0, -1),
    present: t.past[t.past.length - 1],
    future: [t.present, ...t.future],
  };
}
export function forward(t: Timeline): Timeline {
  if (!t.future.length) return t;
  return { past: [...t.past, t.present], present: t.future[0], future: t.future.slice(1) };
}

type Result = { state: Case; matrix: Matrix };
type Portfolio = { state: Case; plans: Proposal[] };
export function useSolver(c: Case, needPlans: boolean) {
  const [view, setView] = useState<Result>();
  const [sheet, setSheet] = useState<Portfolio>();
  const [problem, setProblem] = useState<{ state: Case; message: string; plans: boolean }>();
  const [retry, bump] = useState(0);
  const want = needPlans && sheet?.state !== c;
  useEffect(() => {
    if (view?.state === c && !want) return;
    let running = true,
      timer: number,
      worker: Worker | undefined;
    function fail(message: string) {
      if (!running) return;
      setProblem({ state: c, message, plans: view?.state === c });
      worker?.terminate();
    }
    setProblem(undefined);
    const mode = view?.state === c ? 'plan' : 'view';
    try {
      const url = URL.createObjectURL(new Blob([CITY_WORKER], { type: 'text/javascript' }));
      try {
        worker = new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
      timer = window.setTimeout(() => fail('计算超时，请缩短步行上限或缩小路网'), 30000);
      worker.onerror = (e) => {
        e.preventDefault();
        fail('无法启动 WebAssembly 计算进程，请检查浏览器支持');
      };
      worker.onmessage = ({ data: r }: { data: ScenarioResponse }) => {
        if (!running || r.serial !== retry) return;
        window.clearTimeout(timer);
        if (r.type === 'error') fail(r.message);
        else if (r.type === 'view') setView({ state: c, matrix: r.data });
        else setSheet({ state: c, plans: r.data });
      };
      const request: ScenarioRequest = { serial: retry, state: c, type: mode };
      worker.postMessage(request);
    } catch (e) {
      fail(errorText(e));
    }
    return () => {
      running = false;
      window.clearTimeout(timer);
      worker?.terminate();
    };
  }, [c, want, view, retry]);
  return {
    view,
    calculating: view?.state !== c,
    plans: sheet?.state === c ? sheet.plans : undefined,
    error: problem?.state === c && (!problem.plans || needPlans) ? problem.message : undefined,
    retry: () => bump((n) => n + 1),
  };
}
export function download(name: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
