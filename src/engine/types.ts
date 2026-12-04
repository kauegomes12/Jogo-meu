/**
 * Estado da simulação: só dados serializáveis (nada de classes, closures ou typed arrays).
 * O terreno fica fora (World), porque é derivado da seed.
 */
import type { Acao } from './data/schema';
import type { RngState } from './rng';

export type Stock = Record<string, number>;

export interface Possession {
  item: string;
  /** Usos ou dias restantes, conforme o item. */
  dur: number;
}

export type Step =
  /**
   * Andar até um tile (ou até o lado dele, com `adj`, para árvores e rochas).
   * O caminho é calculado na primeira vez e guardado aqui, para o estado continuar sendo a verdade.
   */
  | { k: 'move'; x: number; y: number; adj?: boolean; path?: number[] }
  | { k: 'wait'; n: number }
  | { k: 'work'; recipe: string; n: number }
  | { k: 'sleep'; until: number }
  | { k: 'op'; op: Op };

export type Op =
  | { t: 'deposit' }
  | { t: 'takeInputs'; recipe: string; batches: number }
  | { t: 'produce'; recipe: string; site?: number }
  | { t: 'eat'; from: 'stash' | 'store' }
  | { t: 'wash' }
  | { t: 'fetch'; item: string; units: number }
  | { t: 'drink'; from: 'stash' | 'store'; units: number }
  | { t: 'fuelHouse' }
  | { t: 'getPossession'; item: string }
  | { t: 'hoard' }
  | { t: 'steal'; victim: number }
  | { t: 'pilfer' }
  | { t: 'give'; target: number }
  | { t: 'drinkWater' }
  | { t: 'medicate' }
  | { t: 'treat'; patient: number }
  | { t: 'fight'; target: number }
  | { t: 'binge' }
  | { t: 'leave' }
  | { t: 'tavern' }
  | { t: 'startMass' }
  | { t: 'pray' }
  | { t: 'furnish' };

/** Uma lembrança que pesa no humor até `until`. `n` = quantas vezes se somou. */
export interface Memory {
  id: string;
  until: number;
  n: number;
}

export interface Task {
  action: Acao;
  reason: string;
  steps: Step[];
  i: number;
  recipe?: string;
  target?: number;
}

export interface Civ {
  id: number;
  name: string;
  sex: 'm' | 'f';
  settlement: number;
  home: number;
  alive: boolean;
  death?: { tick: number; cause: string };
  x: number;
  y: number;
  profession: string;
  passion: string;
  /** Todos os traços (personalidade, defeito, condição). */
  traits: string[];
  skills: Record<string, number>;
  needs: Record<string, number>;
  health: number;
  stash: Stock;
  carried: Stock;
  possessions: Possession[];
  task: Task | null;
  /** Último tick em que cada tipo de evento pessoal foi emitido (para não inundar o log). */
  lastEvent: Record<string, number>;
  /** Estados que já foram anunciados no log (ex.: 'fome_grave'), para anunciar só a entrada. */
  flags: Record<string, boolean>;
  /** Humor atual, 0..100 (anda aos poucos em direção ao alvo). */
  mood: number;
  memories: Memory[];
  /** Crise em andamento: qual (id em crises.json), até quando, e se a tarefa dela já começou. */
  crisis?: { id: string; until: number; started: boolean; reason: string };
  disease?: { id: string; until: number; treated: boolean };
  /** Inspirado até este tick. */
  inspiredUntil?: number;
  /** Tick em que foi embora do vilarejo (alive fica false). */
  departed?: number;
  /** Laços com outras pessoas: positivo = amizade, negativo = rivalidade. */
  ties: Tie[];
}

export interface Tie {
  id: number;
  v: number;
}

export type BuildingKind = 'armazem' | 'casa' | 'oficina' | 'taverna' | 'capela';

export interface Building {
  id: number;
  kind: BuildingKind;
  settlement: number;
  /** Índice da planta no mapa local (geometria, porta, móveis). */
  plan: number;
  profession?: string;
  residents: number[];
  fuel: number;
  ash: number;
  /** Móveis da casa (conforto). */
  comfort?: number;
  /** Capela: missa em andamento até este tick, com ou sem velas. */
  mass?: { until: number; priest: number; candles: boolean; n: number };
}

export interface Settlement {
  id: number;
  name: string;
  x: number;
  y: number;
  storehouse: number;
  stock: Stock;
  /** Unidades de bens duráveis feitas por perfeccionistas (duram mais). */
  premium: Stock;
  /** Meta de estoque por item (recalculada periodicamente). */
  targets: Stock;
  /** Falta relativa por item, 0..1. */
  shortage: Stock;
  /** Tiles do mapa local (índices) para cada local de coleta, do mais perto ao mais longe. */
  sites: Record<string, number[]>;
  /** Quantos civis estão trabalhando em cada receita agora. */
  workers: Record<string, number>;
  /** Último tick em que a falta de cada item foi anunciada. */
  lastShortageEvent: Record<string, number>;
}

export interface SimEvent {
  id: number;
  tick: number;
  type: string;
  actors: number[];
  data: Record<string, string | number>;
}

export type Command = { type: 'setProfession'; civ: number; profession: string };

export interface CommandRecord {
  tick: number;
  cmd: Command;
}

export interface SimState {
  version: 4;
  seed: string;
  tick: number;
  rng: RngState;
  nextId: number;
  settlements: Settlement[];
  buildings: Building[];
  civs: Civ[];
  /** Últimos eventos (janela limitada). */
  events: SimEvent[];
  eventCount: number;
  eventsByType: Record<string, number>;
  produced: Record<string, number>;
  /** Árvores derrubadas no mapa local: tile e tick em que rebrotam (ordem de derrubada). */
  felled: { i: number; until: number }[];
  commandLog: CommandRecord[];
}
