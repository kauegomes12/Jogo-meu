/** Mensagens entre a UI (thread principal) e o worker da simulação. */
import type { EconomyRow } from '../engine/economy';
import type { BuildingPlan } from '../engine/local';
import type { Command, SimEvent, SimState } from '../engine/types';

export type Speed = 0 | 1 | 3 | 6;

export type ToWorker =
  | { type: 'init'; seed: string }
  | { type: 'speed'; speed: Speed }
  | { type: 'command'; cmd: Command }
  /** Trocar o vilarejo que o jogador está vendo de perto. */
  | { type: 'view'; settlement: number };

export interface WorldMsg {
  type: 'world';
  seed: string;
  width: number;
  height: number;
  biome: Uint8Array;
  ore: Uint8Array;
  /** Território: o id do reino de cada tile (0 = terra de ninguém). */
  territory: Int32Array;
  /** Tamanho em tiles do mundo da área de cada vilarejo (lado do quadrado). */
  villageSpan: number;
}

/**
 * Mapa de perto do vilarejo visto: mandado ao trocar de vilarejo (`fresh`) e quando ele muda
 * (uma casa nova ficou pronta). Árvores derrubadas vêm no estado.
 */
export interface LocalMsg {
  type: 'local';
  settlement: number;
  fresh: boolean;
  local: {
    size: number;
    ground: Uint8Array;
    obj: Uint8Array;
    plans: BuildingPlan[];
    lots: BuildingPlan[];
  };
}

export interface SnapshotMsg {
  type: 'snapshot';
  /** Vilarejo visto de perto. */
  viewed: number;
  /**
   * Estado só do vilarejo visto: pessoas, famílias e construções dele (os vilarejos e os reinos
   * vêm todos). `eventsByType` conta só os eventos do vilarejo visto. Sem a lista de eventos.
   */
  state: SimState;
  /** Eventos novos de todos os vilarejos, com `s` sempre preenchido. */
  events: SimEvent[];
  /** Nomes de quem aparece nos eventos novos e não mora no vilarejo visto. */
  names: Record<number, string>;
  economy: EconomyRow[];
  speed: Speed;
  /** Ticks por segundo efetivamente rodados (para conferir a velocidade). */
  tps: number;
}

/** Território novo (um vilarejo cresceu, nasceu, virou ruína ou mudou de reino). */
export interface TerritoryMsg {
  type: 'territory';
  territory: Int32Array;
}

/** Um caminho entre dois vilarejos, para desenhar no mapa do mundo. */
export interface RoadLine {
  a: number;
  b: number;
  /** Tiles do mundo, do vilarejo de menor id ao de maior. */
  path: number[];
  /** Já virou estrada (bastante viagens)? */
  road: boolean;
  /** Sem caminho por terra (de barco). */
  boat: boolean;
}

/** Caminhos novos (uma viagem por um caminho novo, uma trilha que virou estrada). */
export interface RoadsMsg {
  type: 'roads';
  roads: RoadLine[];
}

export type FromWorker = WorldMsg | LocalMsg | SnapshotMsg | TerritoryMsg | RoadsMsg;
