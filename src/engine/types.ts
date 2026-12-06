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
  /** Esperar n ticks, ou até o tick `until` (hora marcada, como o fim da missa). */
  | { k: 'wait'; n: number; until?: number }
  | { k: 'work'; recipe: string; n: number }
  | { k: 'sleep'; until: number }
  | { k: 'op'; op: Op };

export type Op =
  | { t: 'deposit' }
  | { t: 'takeInputs'; recipe: string; batches: number }
  | { t: 'produce'; recipe: string; site?: number }
  | { t: 'eat'; from: 'home' | 'store' }
  | { t: 'wash' }
  | { t: 'fetch'; item: string; units: number; gift?: boolean }
  | { t: 'drink'; from: 'home' | 'store'; units: number }
  | { t: 'fuelHouse' }
  | { t: 'getPossession'; item: string; gift?: boolean }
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
  | { t: 'furnish' }
  | { t: 'shop' }
  | { t: 'build'; obra: number; ticks: number };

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
  /** Família que paga os insumos e é dona do que se produz (o mestre da oficina, ou a própria). */
  payer?: number;
}

export interface Civ {
  id: number;
  name: string;
  sex: 'm' | 'f';
  /** Povo de origem (língua, aparência, cultura). */
  povo: string;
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
  /** Família (quem mora junto, um bolso e um estoque). */
  family: number;
  carried: Stock;
  /** Família dona do que se carrega (o patrão, numa tarefa de oficina). Sem valor = a própria. */
  carriedFor?: number;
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
  /** Tick da última troca de ofício (não troca de novo antes de uma estação). */
  careerSince?: number;
  /** Ofício de antes de virar guarda (para voltar a ele). */
  prevProfession?: string;
  /** Guarda: dias seguidos sem receber o salário. */
  unpaid?: number;
  /** Preso na cadeia até este tick. */
  jail?: { until: number; building: number };
  /** Quantas vezes foi pego roubando pela guarda. */
  crimes?: number;
  /** Na estrada, conduzindo esta carroça (fora do vilarejo: não age nem precisa de nada até voltar). */
  away?: number;
}

export interface Tie {
  id: number;
  v: number;
}

export type BuildingKind = 'armazem' | 'casa' | 'oficina' | 'taverna' | 'capela' | 'solar' | 'cadeia';

export interface Building {
  id: number;
  kind: BuildingKind;
  settlement: number;
  /** Índice da planta no mapa local (geometria, porta, móveis). */
  plan: number;
  /** Casa erguida num lote (índice em LocalMap.lots); a planta é refeita a partir dele ao carregar. */
  lot?: number;
  profession?: string;
  residents: number[];
  fuel: number;
  ash: number;
  /** Família dona (casa, oficina, taverna, armazém). Sem dono = de todos (capela). */
  owner?: number;
  /** Móveis da casa (conforto). */
  comfort?: number;
  /** Capela: missa em andamento até este tick, com ou sem velas. */
  mass?: { until: number; priest: number; candles: boolean; n: number };
}

/** Família: um bolso (moedas inteiras) e o estoque guardado em casa. */
export interface Family {
  id: number;
  /** Sobrenome. */
  name: string;
  /** Vilarejo onde a família mora. */
  settlement: number;
  members: number[];
  house: number;
  money: number;
  stock: Stock;
  /** A família do senhor da vila. */
  lord?: boolean;
  /** Hospedada na taverna enquanto a casa encomendada fica pronta: valor por dia e dias sem pagar. */
  lodging?: { perDay: number; unpaid: number };
  /** Mora de aluguel: dono, valor por dia e dias sem pagar. */
  rent?: { landlord: number; perDay: number; unpaid: number };
  /** Acabou (morreram todos ou foram embora). */
  gone?: boolean;
}

/** Mercadoria à venda na feira: dono, quantidade e quando chegou. */
export interface Lot {
  f: number;
  q: number;
  t: number;
}

export interface Settlement {
  id: number;
  name: string;
  /** Abandonado (tick): virou ruína, sem moradores; o lugar pode ser fundado de novo. */
  ruin?: number;
  /** Fundado durante o jogo (tick) e de onde saíram os fundadores. */
  founded?: { tick: number; from: number };
  /** Forasteiros mandados embora por falta de casa desde a última fundação (empurra gente a fundar). */
  pressure: number;
  /** Tick da última aldeia fundada por gente daqui. */
  lastFounding?: number;
  /** Posição no mapa do mundo (centro do mapa de perto). */
  x: number;
  y: number;
  /** Povo de quem fundou o vilarejo (a língua dos nomes e de quem chega de fora). */
  povo: string;
  /** Moradores vivos de cada povo (contado uma vez por dia). */
  folk: Record<string, number>;
  /** Chave do gerador do mapa de perto (com x e y, refaz o mesmo mapa ao carregar). */
  mapKey: string;
  /** Família do senhor da vila. */
  lord: number;
  /** Reino a que o vilarejo (e o seu senhor) responde. */
  realm: number;
  /** Moradores para que o mapa de perto foi planejado na fundação (refaz o mesmo mapa ao carregar). */
  planPop: number;
  /** Impostos (feira + talha) já contados para o último tributo ao rei. */
  taxMark: number;
  /** Árvores derrubadas no mapa de perto: tile e tick em que rebrotam (ordem de derrubada). */
  felled: { i: number; until: number }[];
  storehouse: number;
  /** Tudo o que está à venda na feira, somado por item (inclui o armazém do senhor). */
  stock: Stock;
  /** Unidades de bens duráveis feitas por perfeccionistas (duram mais). */
  premium: Stock;
  /** Mercadoria à venda na feira, por item (a soma das quantidades é `stock`). */
  lots: Record<string, Lot[]>;
  /** Preço da feira por item, em moedas. */
  prices: Record<string, number>;
  /** Moedas por pessoa da família do meio (para pobreza e riqueza). */
  medianWealth: number;
  /** Meta de estoque por item (recalculada periodicamente). */
  targets: Stock;
  /** Falta relativa por item, 0..1. */
  shortage: Stock;
  /** Tiles do mapa local (índices) para cada local de coleta, do mais perto ao mais longe. */
  sites: Record<string, number[]>;
  /** Quantos civis estão trabalhando em cada receita agora. */
  workers: Record<string, number>;
  /** Moedas por hora que cada ofício rende (suavizado, para a troca de ofício). */
  earnings: Record<string, number>;
  /** Fração das vezes em que havia trabalho no ofício quando alguém dele foi decidir (suavizada). */
  occupation: Record<string, number>;
  /** Amostras do dia para a ocupação: decisões com trabalho no ofício e decisões ao todo. */
  occ: { busy: Record<string, number>; staff: Record<string, number> };
  /** Nível de cada imposto (0 baixo, 1 normal, 2 alto) e quantos guardas o senhor quer. */
  policy: Policy;
  /** Impostos que o jogador fixou (o senhor não mexe neles). */
  policyByPlayer: Record<string, boolean>;
  /** Último tick em que o senhor mudou algum imposto. */
  policyChanged: number;
  /** Família do sacerdote (recebe o dízimo), se houver. */
  church?: number;
  /** Moedas arrecadadas e gastas, somadas desde a fundação (impostos, esmolas, salários da guarda). */
  ledger: Record<string, number>;
  /** Último tick em que a falta de cada item foi anunciada. */
  lastShortageEvent: Record<string, number>;
}

/** Obra de uma casa num lote vazio: quem paga, para quê, materiais e trabalho. */
export interface Obra {
  id: number;
  settlement: number;
  /** Índice do lote no mapa local. */
  lot: number;
  /** Família dona da obra (paga materiais e salários, fica com a casa). */
  owner: number;
  /** morar: a família dona se muda para lá; vender: fica vazia, para vender ou alugar. */
  purpose: 'morar' | 'vender';
  /** Materiais já entregues na obra. */
  have: Stock;
  /** Ticks de trabalho feitos e o total. */
  done: number;
  total: number;
  started: number;
}

/**
 * Carroça na estrada: um carroceiro do vilarejo `home` vai até `dest` e volta. Na compra, leva o
 * dinheiro do senhor e volta com a mercadoria; no tributo, leva as moedas ao rei.
 */
export interface Cart {
  id: number;
  kind: 'compra' | 'tributo';
  home: number;
  dest: number;
  /** O carroceiro. */
  civ: number;
  leg: 'ida' | 'volta';
  /** Começo e fim (ticks) do trecho atual. */
  start: number;
  arrive: number;
  /** Moedas a bordo (do senhor, ou o tributo). */
  money: number;
  /** Mercadoria a bordo. */
  cargo: Stock;
  /** O que a compra vai buscar. */
  want: string[];
}

/** Caminho entre dois vilarejos (a < b): viagens feitas; com bastante uso vira estrada. */
export interface Road {
  a: number;
  b: number;
  trips: number;
}

/** Um reino: o rei (o senhor da capital), as leis que valem em todos os seus vilarejos e as contas. */
export interface Realm {
  id: number;
  name: string;
  povo: string;
  /** Vilarejo da capital (o senhor de lá é o rei). */
  capital: number;
  /** Nível de cada lei (0, 1, 2). */
  laws: Laws;
  /** Leis que o jogador fixou (o rei não mexe nelas). */
  lawsByPlayer: Record<string, boolean>;
  lawsChanged: number;
  /** Moedas recebidas de tributo, somadas desde a fundação. */
  ledger: Record<string, number>;
  /** Acabou (tick): a capital foi abandonada sem outro vilarejo, ou o reino foi absorvido por outro. */
  end?: number;
}

export interface Laws {
  tributo: number;
  teto: number;
  justica: number;
}

export interface Policy {
  feira: number;
  talha: number;
  dizimo: number;
}

export interface SimEvent {
  id: number;
  tick: number;
  type: string;
  actors: number[];
  data: Record<string, string | number>;
  /** Vilarejo onde aconteceu (quando não dá para saber pelos atores). */
  s?: number;
}

export type Command =
  | { type: 'setProfession'; civ: number; profession: string }
  /** O jogador fixa um imposto num nível (ou devolve a decisão ao senhor com `level` null). */
  | { type: 'setPolicy'; settlement: number; key: 'feira' | 'talha' | 'dizimo'; level: number | null }
  /** O jogador fixa uma lei do reino (ou devolve a decisão ao rei com `level` null). */
  | { type: 'setLaw'; realm: number; key: 'tributo' | 'teto' | 'justica'; level: number | null };

export interface CommandRecord {
  tick: number;
  cmd: Command;
}

export interface SimState {
  version: 10;
  seed: string;
  tick: number;
  rng: RngState;
  nextId: number;
  settlements: Settlement[];
  realms: Realm[];
  buildings: Building[];
  civs: Civ[];
  families: Family[];
  /** Moedas que entraram (forasteiros) e saíram (quem foi embora) do vilarejo. */
  moneyIn: number;
  moneyOut: number;
  /** Últimos eventos (janela limitada). */
  events: SimEvent[];
  eventCount: number;
  eventsByType: Record<string, number>;
  produced: Record<string, number>;
  /** Obras em andamento (casas novas em lotes vazios). */
  obras: Obra[];
  /** Carroças na estrada. */
  carts: Cart[];
  /** Caminhos entre vilarejos já percorridos (trilhas e estradas). */
  roads: Road[];
  commandLog: CommandRecord[];
}
