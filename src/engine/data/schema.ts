/**
 * Schemas dos arquivos em data/. O código define o VOCABULÁRIO (tipos de efeito,
 * ações, locais do terreno); os dados fazem as combinações.
 */
import { z } from 'zod';

const id = z.string().regex(/^[a-z0-9_]+$/, 'IDs devem ser minúsculos, ASCII, snake_case');
const qtdMap = z.record(id, z.number().positive());

// ---------- Vocabulário fixo do código ----------

/** Feições do terreno onde uma coleta pode acontecer. */
export const LOCAIS = ['planicie', 'campo', 'floresta', 'areia', 'minerio'] as const;
export const ESTACOES = ['primavera', 'verao', 'outono', 'inverno'] as const;
/** Ações que a IA dos civis sabe executar. */
export const ACOES = [
  'dormir', 'comer', 'aquecer', 'lavar', 'beber', 'abastecer_casa', 'buscar_posse',
  'trabalhar', 'bico', 'acumular', 'roubar', 'dividir', 'ocioso', 'ficar_em_casa', 'bebedeira',
] as const;
/** Como cada necessidade é satisfeita (cada uma tem lógica própria no código). */
export const SATISFACOES = ['comer', 'dormir', 'aquecer', 'lavar', 'beber'] as const;
export const CATEGORIAS_ITEM = [
  'bruto', 'insumo', 'comida', 'bebida', 'higiene', 'combustivel', 'ferramenta', 'vestuario', 'acessorio',
] as const;

export type Local = (typeof LOCAIS)[number];
export type Estacao = (typeof ESTACOES)[number];
export type Acao = (typeof ACOES)[number];

// ---------- Mundo ----------

export const MundoSchema = z.object({
  largura: z.number().int().min(64).max(2048),
  altura: z.number().int().min(64).max(2048),
  escalaElevacao: z.number().positive(),
  oitavasElevacao: z.number().int().min(1).max(8),
  escalaUmidade: z.number().positive(),
  oitavasUmidade: z.number().int().min(1).max(8),
  escalaMinerio: z.number().positive(),
  nivelMar: z.number().min(0).max(1),
  larguraPraia: z.number().min(0).max(0.2),
  colina: z.number().min(0).max(1),
  montanha: z.number().min(0).max(1),
  umidadeFloresta: z.number().min(0).max(1),
  umidadePlanicie: z.number().min(0).max(1),
  limiarMinerio: z.number().min(0).max(1),
  vilarejo: z.object({
    margemBorda: z.number().int().nonnegative(),
    raioNucleo: z.number().int().positive(),
    raioCampos: z.number().int().positive(),
    raioRecursos: z.number().int().positive(),
    sitiosPorLocal: z.number().int().positive(),
  }),
  /** Mapa de perto do vilarejo (1 tile ≈ 2 m). */
  local: z.object({
    tamanho: z.number().int().min(48).max(512),
    /** Tiles do mundo por tile local (o mapa local é uma miniatura dos arredores). */
    escala: z.number().positive(),
    /** Quanto as bordas dos biomas são distorcidas, em tiles do mundo. */
    distorcao: z.number().nonnegative(),
    densidadeMata: z.number().min(0).max(1),
    arvoresSoltas: z.number().min(0).max(1),
    densidadeRochas: z.number().min(0).max(1),
    densidadeMinerio: z.number().min(0).max(1),
    raioVila: z.number().int().positive(),
    anelRuas: z.number().int().positive(),
    raioLavouras: z.number().int().positive(),
    canteiros: z.number().int().positive(),
    casasSobrando: z.number().int().nonnegative(),
    sitiosPorLocal: z.number().int().positive(),
    diasRebrotaArvore: z.number().positive(),
  }),
});

// ---------- Itens, profissões, receitas ----------

export const ItemSchema = z.object({
  id,
  nome: z.string(),
  categoria: z.enum(CATEGORIAS_ITEM),
  nutricao: z.number().positive().optional(),
  /** Nutrição quando comido cru, só em desespero (ex.: grão cru). */
  emergencia: z.number().positive().optional(),
  combustivel: z.number().positive().optional(),
  /** Bens duráveis: quantos usos (ferramentas) ou dias (roupa, óculos) duram. */
  durabilidade: z.number().positive().optional(),
  desgaste: z.enum(['uso', 'dia']).optional(),
});

export const ProfissaoSchema = z.object({
  id,
  nome: z.string(),
  /** Nome da oficina, mostrado no mapa (ex.: Padaria). */
  oficina: z.string().optional(),
  cor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  tags: z.array(id).default([]),
  ferramenta: id.optional(),
  /** Profissões de coleta trabalham num local do terreno; as outras numa oficina no vilarejo. */
  local: z.enum(LOCAIS).optional(),
});

export const ReceitaSchema = z.object({
  id,
  profissao: id,
  entradas: qtdMap.default({}),
  saidas: qtdMap,
  /** Duração de um lote, em horas do jogo (24 por dia). */
  horas: z.number().positive(),
  /** Multiplicador da quantidade produzida por estação (padrão 1). */
  estacoes: z.partialRecord(z.enum(ESTACOES), z.number().nonnegative()).default({}),
});

// ---------- Necessidades ----------

export const NecessidadeSchema = z.object({
  id,
  nome: z.string(),
  satisfeitoPor: z.enum(SATISFACOES),
  /** Necessidade de todos ou só de quem tem um traço que a adiciona. */
  universal: z.boolean(),
  decaimentoPorDia: z.number().nonnegative(),
  /** Abaixo disso a necessidade é crítica. */
  critico: z.number().min(0).max(1),
  danoSaudePorDia: z.number().nonnegative(),
  /** Multiplicador de produção enquanto crítica. */
  multProducaoCritico: z.number().nonnegative().default(1),
  /** Item consumido para satisfazer (comer usa qualquer comida). */
  item: id.optional(),
  /** Quanto cada unidade do item restaura. */
  restauraPorUnidade: z.number().positive().optional(),
});

// ---------- Traços e vocabulário de efeitos ----------

export const EfeitoSchema = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('multProducao'), valor: z.number().nonnegative(), tags: z.array(id).optional() }),
  z.object({ tipo: z.literal('multDecaimento'), necessidade: id, valor: z.number().nonnegative() }),
  z.object({ tipo: z.literal('multConsumo'), necessidade: id, valor: z.number().positive() }),
  z.object({ tipo: z.literal('necessidadeExtra'), necessidade: id }),
  z.object({ tipo: z.literal('pesoAcao'), acao: z.enum(ACOES), valor: z.number().nonnegative() }),
  z.object({ tipo: z.literal('recusaTrabalho'), tags: z.array(id).min(1) }),
  z.object({ tipo: z.literal('evitaSair'), necessidade: id, abaixoDe: z.number().min(0).max(1) }),
  z.object({ tipo: z.literal('requerItem'), item: id, multSem: z.number().nonnegative() }),
  z.object({ tipo: z.literal('multSaude'), valor: z.number().nonnegative() }),
  z.object({ tipo: z.literal('multVelocidade'), valor: z.number().positive() }),
  z.object({ tipo: z.literal('multAprendizado'), valor: z.number().nonnegative() }),
  z.object({ tipo: z.literal('multDesgaste'), valor: z.number().nonnegative() }),
  z.object({ tipo: z.literal('desperdicio'), valor: z.number().min(0).max(1) }),
  z.object({ tipo: z.literal('despensa'), dias: z.number().nonnegative() }),
  z.object({ tipo: z.literal('acumulaItens'), quantidade: z.number().int().positive() }),
  z.object({ tipo: z.literal('multDurabilidadeProduto'), valor: z.number().positive() }),
  z.object({ tipo: z.literal('impulso'), acao: z.enum(ACOES), porDia: z.number().min(0).max(1) }),
]);

export const TracoSchema = z.object({
  id,
  nome: z.string(),
  categoria: z.enum(['personalidade', 'defeito', 'condicao']),
  descricao: z.string(),
  /** Peso relativo de sorteio dentro da categoria. */
  peso: z.number().positive().default(1),
  incompativel: z.array(id).default([]),
  efeitos: z.array(EfeitoSchema),
});

// ---------- Configuração de simulação e balanceamento ----------

export const ConfigSchema = z.object({
  tempo: z.object({
    ticksPorSegundo: z.number().int().positive(),
    ticksPorDia: z.number().int().positive(),
    diasPorEstacao: z.number().int().positive(),
    horaAcordar: z.number().min(0).max(1),
    horaDormir: z.number().min(0).max(1),
  }),
  populacao: z.object({
    inicial: z.number().int().positive(),
    moradoresPorCasa: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    tracosPersonalidade: z.number().int().nonnegative(),
    chanceCondicao: z.number().min(0).max(1),
    chancePaixaoIgualProfissao: z.number().min(0).max(1),
    profissoesIniciais: z.record(id, z.number().nonnegative()),
    chancePosseInicial: z.record(id, z.number().min(0).max(1)),
  }),
  movimento: z.object({ velocidade: z.number().positive() }),
  trabalho: z.object({
    lotesPorViagem: z.number().int().positive(),
    multSemFerramenta: z.number().nonnegative(),
    periciaBase: z.number().nonnegative(),
    periciaPeso: z.number().nonnegative(),
    aprendizadoPorTick: z.number().nonnegative(),
    multPaixao: z.number().positive(),
    permitirBico: z.boolean(),
    limiarBico: z.number().min(0).max(1),
  }),
  economia: z.object({
    ticksEntreMetas: z.number().int().positive(),
    diasReservaComida: z.number().nonnegative(),
    diasReservaInverno: z.number().nonnegative(),
    diasReservaCombustivel: z.number().nonnegative(),
    diasReservaConsumo: z.number().nonnegative(),
    lotesReservaInsumo: z.number().nonnegative(),
    reservaDuraveis: z.number().nonnegative(),
    despensaDias: z.number().nonnegative(),
    capacidadeCarga: z.number().positive(),
    estoqueInicial: z.record(id, z.number().nonnegative()),
    combustivelInicialCasa: z.number().nonnegative(),
  }),
  clima: z.object({
    /** Frio por estação (0 = sem frio, 1 = inverno pleno). */
    frio: z.record(z.enum(ESTACOES), z.number().min(0).max(1)),
    perdaCalorForaPorDia: z.number().nonnegative(),
    perdaCalorCasaFriaPorDia: z.number().nonnegative(),
    ganhoCalorCasaQuentePorDia: z.number().nonnegative(),
    multRoupa: z.number().nonnegative(),
    combustivelCasaPorDia: z.number().nonnegative(),
  }),
  saude: z.object({
    recuperacaoPorDia: z.number().nonnegative(),
    energiaRecuperacaoPorDia: z.number().nonnegative(),
  }),
  social: z.object({
    chanceFlagrante: z.number().min(0).max(1),
    limiarFomeRoubo: z.number().min(0).max(1),
    limiarFomeDoacao: z.number().min(0).max(1),
    intervaloEventoCivilDias: z.number().nonnegative(),
  }),
});

// ---------- Nomes e textos ----------

export const NomesSchema = z.object({
  masculinos: z.array(z.string()).min(10),
  femininos: z.array(z.string()).min(10),
  sobrenomes: z.array(z.string()).min(10),
  vilarejos: z.array(z.string()).min(1),
});

export const TextosSchema = z.object({
  estacoes: z.record(z.enum(ESTACOES), z.string()),
  acoes: z.record(z.enum(ACOES), z.string()),
  motivos: z.record(z.string(), z.string()),
  eventos: z.record(z.string(), z.object({ texto: z.string(), importancia: z.number().int().min(1).max(3) })),
});

export type MundoConfig = z.infer<typeof MundoSchema>;
export type ItemDef = z.infer<typeof ItemSchema>;
export type ProfissaoDef = z.infer<typeof ProfissaoSchema>;
export type ReceitaDef = z.infer<typeof ReceitaSchema>;
export type NecessidadeDef = z.infer<typeof NecessidadeSchema>;
export type Efeito = z.infer<typeof EfeitoSchema>;
export type TracoDef = z.infer<typeof TracoSchema>;
export type Config = z.infer<typeof ConfigSchema>;
export type Nomes = z.infer<typeof NomesSchema>;
export type Textos = z.infer<typeof TextosSchema>;
