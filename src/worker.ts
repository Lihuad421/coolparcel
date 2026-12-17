import { initialize, evaluate, optimize, type ScenarioRequest, type ScenarioResponse } from './bridge';
const engine = initialize();
self.onmessage = async ({ data }: { data: ScenarioRequest }) => {
  const { type, state, serial } = data;
  let reply: ScenarioResponse;
  try {
    const wasm = await engine;
    reply =
      type === 'view'
        ? { serial, type, data: evaluate(wasm, state) }
        : { serial, type, data: optimize(wasm, state) };
  } catch (e) {
    reply = { serial, type: 'error', message: e instanceof Error ? e.message : '计算中断' };
  }
  self.postMessage(reply);
};
