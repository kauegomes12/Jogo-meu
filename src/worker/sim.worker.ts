/**
 * Worker da simulação: dono do laço de tempo. Roda ticks fixos na taxa da velocidade escolhida,
 * aplica comandos da UI no próximo tick e manda snapshots. O motor em si não sabe de nada disso.
 */
import { economyReport } from '../engine/economy';
import { mapOf } from '../engine/context';
import { createSimulation, step, type Simulation } from '../engine/sim';
import type { Command } from '../engine/types';
import type { FromWorker, Speed, ToWorker } from './protocol';

interface WorkerScope {
  postMessage(msg: FromWorker, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<ToWorker>) => void) | null;
}
const scope = self as unknown as WorkerScope;

const LOOP_MS = 25;
const MAX_TICKS_PER_LOOP = 25;

let sim: Simulation | undefined;
let speed: Speed = 0;
let pending: Command[] = [];
let lastEventSent = 0;
let carry = 0;
let last = performance.now();
let tpsWindow: number[] = [];
let timer: ReturnType<typeof setInterval> | undefined;
/** Quantas plantas o mapa tinha na última vez que foi mandado à UI. */
let plansSent = 0;

function sendSnapshot(): void {
  if (!sim) return;
  const { state, ctx } = sim;
  const fresh = state.eventCount - lastEventSent;
  const events = fresh > 0 ? state.events.slice(-Math.min(fresh, state.events.length)) : [];
  lastEventSent = state.eventCount;
  const now = performance.now();
  tpsWindow = tpsWindow.filter((t) => now - t < 1000);
  scope.postMessage({
    type: 'snapshot',
    state: { ...state, events: [] },
    events,
    economy: economyReport(state, ctx, state.settlements[0]!),
    speed,
    tps: tpsWindow.length,
  });
}

function loop(): void {
  if (!sim) return;
  const now = performance.now();
  const dt = (now - last) / 1000;
  last = now;
  let n = 0;
  if (speed > 0) {
    carry += dt * sim.ctx.data.config.tempo.ticksPorSegundo * speed;
    n = Math.min(MAX_TICKS_PER_LOOP, Math.floor(carry));
    // Se o computador não acompanhar, descarta o atraso em vez de acumular (evita espiral).
    carry = Math.min(carry - n, 1);
  }
  // Comandos com o jogo pausado são aplicados num único tick.
  if (n === 0 && pending.length > 0) n = 1;
  for (let i = 0; i < n; i++) {
    step(sim, pending);
    pending = [];
    tpsWindow.push(now);
  }
  if (n > 0) {
    // Casa nova pronta: manda o mapa de perto de novo, antes do snapshot que já tem a construção.
    const local = mapOf(sim.ctx, sim.state.settlements[0]!.id);
    if (local.plans.length !== plansSent) {
      plansSent = local.plans.length;
      const ground = local.ground.slice();
      const obj = local.obj.slice();
      scope.postMessage({ type: 'local', local: { size: local.size, ground, obj, plans: local.plans, lots: local.lots } }, [ground.buffer, obj.buffer]);
    }
    sendSnapshot();
  }
}

scope.onmessage = (e) => {
  const msg = e.data;
  switch (msg.type) {
    case 'init': {
      sim = createSimulation(msg.seed);
      lastEventSent = 0;
      speed = 0;
      pending = [];
      const { world, data } = sim.ctx;
      const local = mapOf(sim.ctx, sim.state.settlements[0]!.id);
      plansSent = local.plans.length;
      const biome = world.biome.slice();
      const ore = world.ore.slice();
      const ground = local.ground.slice();
      const obj = local.obj.slice();
      scope.postMessage({
        type: 'world', seed: msg.seed, width: world.width, height: world.height, biome, ore,
        local: { size: local.size, ground, obj, plans: local.plans, lots: local.lots, worldX: local.worldX, worldY: local.worldY, escala: data.mundo.local.escala },
      }, [biome.buffer, ore.buffer, ground.buffer, obj.buffer]);
      sendSnapshot();
      last = performance.now();
      timer ??= setInterval(loop, LOOP_MS);
      break;
    }
    case 'speed':
      speed = msg.speed;
      carry = 0;
      last = performance.now();
      sendSnapshot();
      break;
    case 'command':
      pending.push(msg.cmd);
      break;
  }
};
