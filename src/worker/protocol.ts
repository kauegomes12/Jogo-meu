/** Mensagens entre a UI (thread principal) e o worker da simulação. */
import type { EconomyRow } from '../engine/economy';
import type { BuildingPlan } from '../engine/local';
import type { Command, SimEvent, SimState } from '../engine/types';

export type Speed = 0 | 1 | 3 | 6;

export type ToWorker =
  | { type: 'init'; seed: string }
  | { type: 'speed'; speed: Speed }
  | { type: 'command'; cmd: Command };

export interface WorldMsg {
  type: 'world';
  seed: string;
  width: number;
  height: number;
  biome: Uint8Array;
  ore: Uint8Array;
  /** Mapa de perto do vilarejo (estático; árvores derrubadas vêm no estado). */
  local: {
    size: number;
    ground: Uint8Array;
    obj: Uint8Array;
    plans: BuildingPlan[];
    worldX: number;
    worldY: number;
    escala: number;
  };
}

export interface SnapshotMsg {
  type: 'snapshot';
  /** Estado sem a lista de eventos (os eventos novos vêm em `events`). */
  state: SimState;
  events: SimEvent[];
  economy: EconomyRow[];
  speed: Speed;
  /** Ticks por segundo efetivamente rodados (para conferir a velocidade). */
  tps: number;
}

export type FromWorker = WorldMsg | SnapshotMsg;
