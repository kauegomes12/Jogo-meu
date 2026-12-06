/**
 * Schemas dos arquivos em data/. O código define o VOCABULÁRIO (tipos de efeito,
 * ações, locais do terreno); os dados fazem as combinações.
 */
import { z } from 'zod';

const id = z.string().regex(/^[a-z0-9_]+$/, 'IDs devem ser minúsculos, ASCII, snake_case');
const qtdMap = z.record(id, z.number().positive());

// ---------- Vocabulário fixo do código ----------

/** Feições do terreno onde uma coleta pode acontecer. */
export const LOCAIS = ['planicie', 'campo', 'floresta', 'areia', 'minerio', 'pedreira'] as const;
export const ESTACOES = ['primavera', 'verao', 'outono', 'inverno'] as const;
/** Ações que a IA dos civis sabe executar. */
export const ACOES = [
  'dormir', 'comer', 'aquecer', 'lavar', 'beber', 'abastecer_casa', 'buscar_posse',
  'trabalhar', 'bico', 'acumular', 'roubar', 'dividir', 'ocioso', 'ficar_em_casa', 'bebedeira',
  'beber_agua', 'tratar', 'repousar', 'greve', 'isolar', 'brigar', 'comilanca', 'ir_embora',
  'lazer', 'rezar', 'celebrar', 'mobiliar', 'comprar', 'patrulhar', 'preso', 'construir',
] as const;
/** Como cada necessidade é satisfeita (cada uma tem lógica própria no código). */
export const SATISFACOES = ['comer', 'dormir', 'aquecer', 'lavar', 'beber', 'agua', 'lazer', 'companhia', 'fe'] as const;
export const CATEGORIAS_ITEM = [
  'bruto', 'insumo', 'comida', 'bebida', 'higiene', 'combustivel', 'ferramenta', 'vestuario', 'acessorio', 'remedio', 'mobilia', 'culto',
] as const;
/** Comportamentos de crise que o código sabe executar. */
export const TIPOS_CRISE = ['greve', 'isolamento', 'bebedeira', 'briga', 'furto', 'comilanca', 'ir_embora'] as const;
/** O que pode causar uma doença (cada origem tem lógica própria no código). */
export const ORIGENS_DOENCA = ['frio', 'sujeira', 'ferimento'] as const;
/** Lembranças que o código cria; todas precisam existir em lembrancas.json. */
export const LEMBRANCAS_DO_CODIGO = [
  'refeicao_boa', 'comeu_cru', 'foi_roubado', 'ladrao_em_casa', 'pego_roubando', 'morte_casa', 'morte_vila',
  'foi_embora_casa', 'dormiu_chao', 'casa_fria', 'recebeu_ajuda', 'ajudou', 'bebeu', 'trabalho_paixao',
  'tiraram_oficio', 'apanhou', 'brigou', 'desabafou', 'foi_tratado', 'curou_alguem', 'chegou_vila', 'inspirado',
  'boa_conversa', 'conversa_amigo', 'discussao', 'amigo_morreu', 'noite_taverna', 'missa', 'missa_com_velas',
  'sem_salario', 'pediu_esmola', 'casa_propria', 'preso', 'virou_guarda',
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
    /** Quantos dos melhores lugares do mundo a fundação experimenta no mapa de perto. */
    candidatos: z.number().int().positive(),
  }),
  /** Como o mundo começa: cada povo funda a sua capital e, se a terra der, mais vilarejos por perto. */
  reinos: z.object({
    /** Lugares com nota até tanto abaixo do melhor do mundo servem para um vilarejo. */
    margemNota: z.number().nonnegative(),
    /** Distância mínima entre dois vilarejos, em tiles do mundo (os mapas de perto não se sobrepõem). */
    distanciaMinima: z.number().positive(),
    /** Distância mínima entre vilarejos de povos diferentes na fundação do mundo. */
    distanciaPovos: z.number().positive(),
    /** Vilarejos extras de um povo ficam até esta distância da capital. */
    raioReino: z.number().positive(),
    /** Quantos vilarejos além da capital cada povo pode fundar no começo. */
    vilasExtras: z.number().int().nonnegative(),
    /** Moradores de um vilarejo que não é capital (mínimo, máximo). */
    populacaoVila: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    /** Raio do território de cada vilarejo: mínimo + tanto por morador, até um máximo (tiles do mundo). */
    raioMinimo: z.number().nonnegative(),
    raioPorMorador: z.number().nonnegative(),
    raioMaximo: z.number().positive(),
    /** Um vilarejo dentro do território de outro reino, com tantas vezes menos gente, passa a esse reino. */
    fatorDominio: z.number().positive(),
    /** Distância mínima de uma aldeia nova até outro vilarejo vivo. */
    distanciaAldeia: z.number().positive(),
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
    /** Pasto mínimo (tiles de grama livre) no mapa de perto para a fundação aceitar o lugar. */
    pastoMinimo: z.number().int().nonnegative(),
    /** Lotes vazios reservados para casas futuras. */
    lotes: z.number().int().nonnegative(),
    diasRebrotaArvore: z.number().positive(),
    pocos: z.number().int().nonnegative(),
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
  /** Moradores que o vilarejo precisa ter para haver alguém neste ofício (aldeia pequena: só o essencial). */
  populacaoMinima: z.number().int().nonnegative().default(0),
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
  /** Abaixo deste nível a necessidade começa a pesar no humor... */
  humorLimiar: z.number().min(0).max(1).default(0.3),
  /** ...até tirar este tanto de humor quando chega a zero. */
  humorPeso: z.number().nonnegative().default(0),
  /** Como aparece na lista do humor (ex.: "Com fome"). */
  humorTexto: z.string().optional(),
});

// ---------- Humor, crises e doenças ----------

export const LembrancaSchema = z.object({
  id,
  nome: z.string(),
  /** Pontos de humor (negativo = ruim). */
  valor: z.number(),
  dias: z.number().positive(),
  /** Quantas vezes a mesma lembrança pode se somar. */
  pilha: z.number().int().positive().default(1),
});

export const CriseSchema = z.object({
  id,
  nome: z.string(),
  tipo: z.enum(TIPOS_CRISE),
  /** Peso de sorteio base (os defeitos multiplicam). */
  peso: z.number().nonnegative(),
  /** Duração em dias. */
  dias: z.number().positive(),
  /** Só acontece com humor abaixo disso. */
  abaixoDe: z.number().min(0).max(100).optional(),
});

export const DoencaSchema = z.object({
  id,
  nome: z.string(),
  origem: z.enum(ORIGENS_DOENCA),
  chancePorDia: z.number().min(0).max(1),
  /** Chance por dia de passar para cada pessoa da mesma casa. */
  contagioPorDia: z.number().min(0).max(1),
  danoSaudePorDia: z.number().nonnegative(),
  multProducao: z.number().nonnegative(),
  /** Pontos de humor que tira enquanto dura. */
  humor: z.number().nonnegative(),
  dias: z.tuple([z.number().positive(), z.number().positive()]),
  /** Doente prefere ficar de cama em casa. */
  repouso: z.boolean(),
  /** Com remédio: para o dano e a doença dura só esta fração do que faltava. */
  multCura: z.number().min(0).max(1),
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
  z.object({ tipo: z.literal('humorBase'), valor: z.number() }),
  z.object({ tipo: z.literal('limiarCrise'), valor: z.number() }),
  z.object({ tipo: z.literal('pesoCrise'), crise: id, valor: z.number().nonnegative() }),
  /** A pessoa não tem esta necessidade (ex.: cético não precisa de fé). */
  z.object({ tipo: z.literal('semNecessidade'), necessidade: id }),
  /** Multiplica a chance de uma conversa virar discussão. */
  z.object({ tipo: z.literal('multDiscussao'), valor: z.number().nonnegative() }),
  /** Multiplica o ganho que a pessoa exige para trocar de ofício. */
  z.object({ tipo: z.literal('resistenciaTroca'), valor: z.number().positive() }),
  /**
   * Como a pessoa governa se for o senhor: níveis a mais (ou a menos) nos impostos e no dízimo,
   * e quanto do que sobra no cofre vira esmola.
   */
  z.object({
    tipo: z.literal('senhor'), imposto: z.number().int().default(0), dizimo: z.number().int().default(0),
    esmola: z.number().positive().default(1),
  }),
  /** Não confia em gente de outro povo: humor que perde com o vilarejo cheio de estrangeiros e briga mais com eles. */
  z.object({ tipo: z.literal('desconfiaEstrangeiros'), humor: z.number().nonnegative(), discussao: z.number().positive() }),
  /** Como a pessoa age se for guarda: chance de fingir que não viu, chance de aceitar suborno. */
  z.object({ tipo: z.literal('guarda'), ignora: z.number().min(0).max(1).default(0), suborno: z.number().min(0).max(1).default(0) }),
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

// ---------- Políticas (impostos) ----------

const ImpostoSchema = z.object({
  nome: z.string(),
  /** Artigo do nome ("a" taxa, "o" dízimo), para os textos. */
  artigo: z.enum(['a', 'o']),
  descricao: z.string(),
  /** Alíquota em cada nível (baixo, normal, alto). */
  niveis: z.array(z.number().min(0).max(1)).length(3),
});

/** Os impostos que o código sabe cobrar; os dados dão nome, texto e alíquotas. */
const LeiSchema = z.object({
  nome: z.string(),
  artigo: z.enum(['a', 'o']),
  descricao: z.string(),
  /** Valor da lei em cada nível (fração do tributo, nível máximo de imposto, vezes até a expulsão). */
  niveis: z.array(z.number().nonnegative()).length(3),
  /** Como se chama cada nível desta lei (ex.: branda, normal, dura). */
  nomesNiveis: z.array(z.string()).length(3),
});

export const PoliticasSchema = z.object({
  niveis: z.array(z.string()).length(3),
  impostos: z.object({ feira: ImpostoSchema, talha: ImpostoSchema, dizimo: ImpostoSchema }),
  /** Leis do reino: valem em todos os vilarejos dele; o rei escolhe pela personalidade. */
  reino: z.object({
    diasEntreMudancas: z.number().nonnegative(),
    leis: z.object({ tributo: LeiSchema, teto: LeiSchema, justica: LeiSchema }),
  }),
  senhor: z.object({
    /** O senhor só mexe num imposto de novo depois de tantos dias. */
    diasEntreMudancas: z.number().nonnegative(),
    /** Cofre abaixo desta fração da reserva: o senhor sobe impostos. */
    cofreBaixo: z.number().nonnegative(),
    /** Cofre acima de tantas vezes a reserva: o senhor baixa impostos. */
    cofreAlto: z.number().nonnegative(),
  }),
  igreja: z.object({
    /** Moedas que a família do sacerdote guarda antes de dar esmola. */
    reserva: z.number().nonnegative(),
    /** Fração do que passa da reserva que vira esmola, por dia. */
    esmola: z.number().min(0).max(1),
  }),
});
export type Politicas = z.infer<typeof PoliticasSchema>;
export type ImpostoId = keyof Politicas['impostos'];
export type LeiId = keyof Politicas['reino']['leis'];

// ---------- Configuração de simulação e balanceamento ----------

export const ConfigSchema = z.object({
  tempo: z.object({
    ticksPorSegundo: z.number().int().positive(),
    ticksPorDia: z.number().int().positive(),
    diasPorEstacao: z.number().int().positive(),
    horaAcordar: z.number().min(0).max(1),
    horaDormir: z.number().min(0).max(1),
    /** A partir desta hora, quem está à toa pode ir à taverna. */
    horaLazer: z.number().min(0).max(1),
  }),
  populacao: z.object({
    inicial: z.number().int().positive(),
    moradoresPorCasa: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    tracosPersonalidade: z.number().int().nonnegative(),
    chanceCondicao: z.number().min(0).max(1),
    chancePaixaoIgualProfissao: z.number().min(0).max(1),
    profissoesIniciais: z.record(id, z.number().nonnegative()),
    /** Ofícios que todo vilarejo tem ao menos um na fundação, mesmo pequeno (a proporção daria zero). */
    profissoesGarantidas: z.array(id),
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
  /** Guarda, prisão e expulsão. */
  lei: z.object({
    /** Um guarda para cada tantos moradores (a partir de `populacaoMinima`). */
    habitantesPorGuarda: z.number().positive(),
    populacaoMinima: z.number().int().nonnegative(),
    /** Moedas por dia que o senhor paga a cada guarda. */
    salarioGuarda: z.number().int().nonnegative(),
    /** O senhor só contrata se tiver o salário de todos por tantos dias. */
    diasReservaSalario: z.number().nonnegative(),
    /** Dias sem salário até o guarda largar o posto. */
    diasSemSalario: z.number().int().positive(),
    /** Distância (tiles) em que um guarda pode ver um roubo. */
    raioGuarda: z.number().positive(),
    /** Chance de um guarda por perto pegar o ladrão (cai com a distância; sem lança, pela metade). */
    chancePegar: z.number().min(0).max(1),
    multSemLanca: z.number().min(0).max(1),
    /** O ladrão oferece suborno se tiver ao menos isto; o guarda leva até `subornoMax`. */
    subornoMin: z.number().int().nonnegative(),
    subornoMax: z.number().int().nonnegative(),
    diasPrisao: z.number().positive(),
    /** Horas (fração do dia) em que os presos recebem comida e água. */
    horasRefeicaoPresos: z.array(z.number().min(0).max(1)),
  }),
  /** Obras: casas novas erguidas em lotes vazios. */
  construcao: z.object({
    /** Materiais de uma casa (comprados na feira pelo dono da obra). */
    materiais: qtdMap,
    /** Horas de trabalho de uma casa (somadas entre todos os que trabalham nela). */
    horas: z.number().positive(),
    /** Obras ao mesmo tempo no vilarejo. */
    maxObras: z.number().int().nonnegative(),
    /** Gente trabalhando numa mesma obra ao mesmo tempo. */
    maxTrabalhadores: z.number().int().positive(),
    /** Rendimento de quem ajuda sem ser do ofício (servente). */
    multServente: z.number().positive(),
    /** Horas de trabalho seguidas numa ida à obra. */
    horasPorIda: z.number().positive(),
    /** Família que encomenda casa para alugar precisa ter o custo vezes isto. */
    folgaRico: z.number().positive(),
    /** O senhor encomenda se tiver o custo além da reserva. */
    folgaSenhor: z.number().nonnegative(),
    /** Casas vazias abaixo das quais o senhor e os ricos querem construir. */
    casasVaziasMin: z.number().int().nonnegative(),
    /** Forasteiro com posses (que pode encomendar a própria casa): chance e dinheiro. */
    chanceForasteiroRico: z.number().min(0).max(1),
    dinheiroForasteiroRico: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
    /** Moedas por dia de quem se hospeda na taverna enquanto a casa fica pronta. */
    hospedagemDia: z.number().int().nonnegative(),
  }),
  /** Troca de ofício pelo ganho. */
  /** Compras na vila vizinha: o senhor compra fora o que ninguém faz no vilarejo (e comida, se está faltando). */
  comercio: z.object({
    faltaMinima: z.number().min(0).max(1),
    diasComidaEmergencia: z.number().nonnegative(),
    /** Itens diferentes que uma carroça vai buscar numa viagem. */
    maxItensPorViagem: z.number().int().positive(),
    /** Quanto do dinheiro do cofre acima da reserva o senhor manda numa viagem de compras. */
    parteDoCofre: z.number().min(0).max(1),
    /** Unidades que cabem numa carroça. */
    capacidade: z.number().int().positive(),
    /** Viagens de compra ao mesmo tempo, por vilarejo. */
    carrocasPorVilarejo: z.number().int().nonnegative(),
    /** Moedas por dia de viagem pagas pelo senhor ao carroceiro. */
    salarioDia: z.number().int().nonnegative(),
    /** Custo de atravessar um tile de cada bioma (0 = intransponível). */
    custoTerreno: z.object({
      agua: z.number().nonnegative(), areia: z.number().nonnegative(), planicie: z.number().nonnegative(),
      campo: z.number().nonnegative(), floresta: z.number().nonnegative(), colina: z.number().nonnegative(),
      montanha: z.number().nonnegative(),
    }),
    /** Custo de terreno que uma carroça vence num dia. */
    custoPorDia: z.number().positive(),
    /** Sem caminho por terra (ilha): custo por tile em linha reta (de barco). */
    custoSemCaminho: z.number().positive(),
    /** Viagens (ida e volta) até a trilha virar estrada, e quanto a estrada encurta a viagem. */
    viagensEstrada: z.number().int().positive(),
    fatorEstrada: z.number().positive().max(1),
    /** Quanto da sobra do vizinho (acima da meta dele) dá para comprar. */
    parteDaSobra: z.number().min(0).max(1),
  }),
  feiraGrande: z.object({
    /** Dia da estação (1 = primeiro) em que os mercadores de fora passam. */
    diaDaEstacao: z.number().int().positive(),
    /** Moradores que o vilarejo precisa ter para os mercadores virem. */
    populacaoMinima: z.number().int().nonnegative(),
    /** Moedas que os mercadores gastam comprando o que sobra (por vilarejo). */
    orcamento: z.number().int().nonnegative(),
    /** Só compram o que passa desta vez a meta da feira. */
    sobraMinima: z.number().positive(),
    /** Pagam o preço da feira com este desconto. */
    desconto: z.number().min(0).max(1),
    /** Categorias que não compram (a comida e a lenha ficam no vilarejo). */
    naoCompram: z.array(z.string()),
    /** Categorias que vendem ao senhor, quando faltam, e quanto de cada item. */
    vendem: z.array(z.string()),
    maxPorItem: z.number().int().nonnegative(),
    /** Parte do cofre do senhor (acima de meia reserva) que ele gasta com os mercadores. */
    parteDoCofre: z.number().min(0).max(1),
    /** Falta mínima para venderem um item. */
    faltaMinima: z.number().min(0).max(1),
  }),
  oficio: z.object({
    diasMinimos: z.number().nonnegative(),
    ocupacaoBaixa: z.number().nonnegative(),
    ocupacaoAlta: z.number().nonnegative(),
    faltaMinima: z.number().min(0).max(1),
    limiarTroca: z.number().positive(),
    ganhoMinimo: z.number().nonnegative(),
    /** Horas de trabalho de verdade num dia (o resto vai em andar, comer, dormir). */
    horasDia: z.number().positive(),
    /** Em quantos dias a falta de um produto deve ser coberta (divide o ganho da falta). */
    diasHorizonte: z.number().positive(),
    maxTrocasPorDia: z.number().int().nonnegative(),
    suavizacao: z.number().min(0).max(1),
    multSemFerramenta: z.number().positive(),
  }),
  economia: z.object({
    ticksEntreMetas: z.number().int().positive(),
    diasReservaComida: z.number().nonnegative(),
    diasReservaInverno: z.number().nonnegative(),
    diasReservaCombustivel: z.number().nonnegative(),
    /** Dias de lenha empilhados para o inverno (com o mesmo fator da estação que a comida). */
    diasReservaInvernoLenha: z.number().nonnegative(),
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
    /** Meta de remédio no armazém por pessoa (mais um por doente sem tratamento). */
    remedioPorPessoa: z.number().nonnegative(),
    /** Chance de se ferir a cada lote de trabalho pesado. */
    acidentePorLote: z.number().min(0).max(1),
  }),
  humor: z.object({
    /** Humor de quem não tem nada de bom nem de ruim (0..100). */
    base: z.number().min(0).max(100),
    /** Quantos pontos por dia o humor anda em direção ao alvo. */
    velocidadePorDia: z.number().positive(),
    /** Humor que a saúde baixa tira (no máximo). */
    pesoSaude: z.number().nonnegative(),
    limiarCrise: z.number().min(0).max(100),
    limiarAlerta: z.number().min(0).max(100),
    chanceCrisePorDia: z.number().min(0),
    limiarInspiracao: z.number().min(0).max(100),
    chanceInspiracaoPorDia: z.number().min(0).max(1),
    diasInspiracao: z.number().positive(),
    multInspiracao: z.number().positive(),
  }),
  /** Fundação de aldeias, migração entre vilarejos e abandono. */
  fundacao: z.object({
    /** Forasteiros mandados embora por falta de casa até gente do vilarejo sair para fundar uma aldeia. */
    pressao: z.number().int().positive(),
    /** Moradores que o vilarejo de origem precisa ter. */
    populacaoOrigem: z.number().int().positive(),
    /** Dias entre duas fundações saindo do mesmo vilarejo. */
    diasEntre: z.number().positive(),
    /** Moradores da aldeia nova (mínimo, máximo): famílias do vilarejo e forasteiros que vêm junto. */
    populacao: z.tuple([z.number().int().positive(), z.number().int().positive()]),
    /** Até onde se vai fundar, a partir do vilarejo de origem (tiles do mundo). */
    raio: z.number().positive(),
    /** Famílias do vilarejo que vão junto, no máximo. */
    maxFamilias: z.number().int().nonnegative(),
    /** Lugares tentados (cada um gera um mapa de perto). */
    tentativas: z.number().int().positive(),
    /** Com menos moradores do que isto, o vilarejo é abandonado e vira ruína. */
    minimoMoradores: z.number().int().nonnegative(),
    /** Até onde uma família vai morar quando sai do vilarejo (tiles do mundo). */
    raioMigracao: z.number().positive(),
    /** Entendimento mínimo com o povo do lugar para ir morar lá ou entrar no reino. */
    afinidadeMinima: z.number().min(0).max(1),
    /** Estação em que se sai para fundar (quem chega planta e colhe antes do inverno). */
    estacao: z.enum(ESTACOES),
    /** Famílias que saem por dia de um vilarejo com fome (sem comida em casa nem na feira). */
    fugaFomePorDia: z.number().int().nonnegative(),
  }),
  imigracao: z.object({
    humorMedioMin: z.number().min(0).max(100),
    diasComidaMin: z.number().nonnegative(),
    chancePorDia: z.number().min(0).max(1),
    maxPopulacao: z.number().int().positive(),
    /** Chance de o forasteiro ser de outro povo (e não do povo do vilarejo). */
    chanceOutroPovo: z.number().min(0).max(1),
  }),
  /** Povos e línguas: quanto uma conversa rende entre línguas diferentes. */
  povos: z.object({
    /** Multiplica a chance de conversar: mesma língua, língua da mesma família, língua estrangeira. */
    entendimento: z.object({ mesmaLingua: z.number().min(0).max(1), mesmaFamilia: z.number().min(0).max(1), estrangeira: z.number().min(0).max(1) }),
  }),
  social: z.object({
    chanceFlagrante: z.number().min(0).max(1),
    limiarFomeRoubo: z.number().min(0).max(1),
    limiarFomeDoacao: z.number().min(0).max(1),
    intervaloEventoCivilDias: z.number().nonnegative(),
    /** De quantos em quantos ticks as conversas são testadas. */
    intervaloConversa: z.number().int().positive(),
    /** Distância (tiles) para duas pessoas conversarem. */
    raioConversa: z.number().positive(),
    /** Companhia ganha por dia estando perto de alguém. */
    ganhoCompanhiaPorDia: z.number().nonnegative(),
    /** Chance de uma conversa marcante, por par, a cada teste. */
    chanceConversa: z.number().min(0).max(1),
    /** Fração das conversas que vira discussão (antes dos traços e laços). */
    chanceDiscussao: z.number().min(0).max(1),
    /** Laço a partir do qual viram amigos / abaixo do qual viram rivais. */
    amizade: z.number().positive(),
    rivalidade: z.number().negative(),
    maxLacos: z.number().int().positive(),
    /** Lazer ganho por dia à toa; a taverna soma este bônus. */
    ganhoLazerPorDia: z.number().nonnegative(),
    ganhoLazerTaverna: z.number().nonnegative(),
    /** Cerveja extra que o armazém guarda para a taverna. */
    cervejaTavernaPorPessoaDia: z.number().nonnegative(),
  }),
  dinheiro: z.object({
    /** Valor de uma hora de trabalho: o preço base de cada item sai das receitas com ele. */
    salarioHora: z.number().positive(),
    /** O preço da feira vai de precoMin × base (sobrando) a precoMax × base (faltando tudo). */
    precoMin: z.number().positive(),
    precoMax: z.number().positive(),
    /** Fração do caminho até o preço novo a cada recálculo (suaviza). */
    suavizacaoPreco: z.number().min(0).max(1),
    /** Parte de cada venda na feira que vai para o senhor. */
    /** O senhor compra mercadoria encalhada há tantos dias, com este desconto sobre o preço. */
    diasEncalhe: z.number().positive(),
    descontoSenhor: z.number().min(0).max(1),
    /** Acima desta reserva o senhor compra também o que sobra na feira (faz o dinheiro circular). */
    reservaSenhor: z.number().nonnegative(),
    /** Fração do salário-hora que o mestre paga por hora de trabalho ao empregado (por lote). */
    fatorSalario: z.number().min(0).max(1),
    /** Quem trabalha por conta própria na oficina de outra família paga ao dono esta fração do valor das horas. */
    taxaOficina: z.number().min(0).max(1),
    /** Dias de comida que a família tenta ter em casa. */
    diasDespensa: z.number().positive(),
    /** Dinheiro inicial: por família (mín., máx.), por pessoa, a mais para mestres de oficina, e o senhor. */
    dinheiroFamilia: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
    dinheiroPorPessoa: z.number().int().nonnegative(),
    dinheiroMestre: z.number().int().nonnegative(),
    dinheiroSenhor: z.number().int().nonnegative(),
    /** Comida inicial em casa, em dias por pessoa (o resto fica no armazém do senhor). */
    diasComidaInicial: z.number().nonnegative(),
    /** Casas: preço de compra, aluguel por dia e dias sem pagar até o despejo. */
    precoCasa: z.number().int().positive(),
    aluguelDia: z.number().int().positive(),
    diasDespejo: z.number().int().positive(),
    /** Dinheiro com que um forasteiro chega (mín., máx.). */
    dinheiroForasteiro: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]),
    /** Serviços: oferta na missa, cobrança do curandeiro (além do remédio) e da taverna (além da cerveja). */
    ofertaMissa: z.number().int().nonnegative(),
    taxaCurandeiro: z.number().int().nonnegative(),
    taxaTaverna: z.number().int().nonnegative(),
    /** Talha: parte por dia do dinheiro de cada família acima da isenção (por pessoa) que vai para o senhor. */
    isencaoTalhaPorPessoa: z.number().nonnegative(),
    /** Fração por dia do que passa da reserva do senhor que ele dá de esmola às famílias pobres. */
    esmolaSenhor: z.number().min(0).max(1),
    /** Humor por pobreza/riqueza: pontos quando a família tem metade / o dobro da do meio. */
    humorPobreza: z.number().nonnegative(),
    humorRiqueza: z.number().nonnegative(),
  }),
  conforto: z.object({
    moveisPorCasa: z.number().int().nonnegative(),
    /** Em média, cada móvel quebra depois destes dias. */
    diasQuebraMovel: z.number().positive(),
    /** Humor de uma casa sem móveis, e quanto cada móvel soma. */
    humorBase: z.number(),
    humorPorMovel: z.number().nonnegative(),
  }),
  fe: z.object({
    /** Fé restaurada numa missa com vela / sem vela / rezando sozinho. */
    ganhoMissa: z.number().min(0).max(1),
    ganhoMissaSemVela: z.number().min(0).max(1),
    ganhoRezaSozinho: z.number().min(0).max(1),
    /** Horas do dia (fração) em que a missa começa. */
    horasMissa: z.array(z.number().min(0).max(1)).min(1),
    duracaoMissaDias: z.number().positive(),
  }),
});

// ---------- Nomes e textos ----------

const SilabasSchema = z.object({
  inicio: z.array(z.string().min(1)).min(3),
  meio: z.array(z.string().min(1)).min(1),
  fimMasculino: z.array(z.string()).min(2),
  fimFeminino: z.array(z.string()).min(2),
  fimSobrenome: z.array(z.string()).min(2),
  fimLugar: z.array(z.string()).min(2),
});

/**
 * Uma língua: nomes tirados de listas (masculinos, femininos, sobrenomes, vilarejos) ou montados
 * de sílabas (começo + meio opcional + fim). Línguas da mesma `familia` se entendem em parte.
 */
export const LinguaSchema = z.object({
  nome: z.string(),
  familia: id,
  masculinos: z.array(z.string()).min(10).optional(),
  femininos: z.array(z.string()).min(10).optional(),
  sobrenomes: z.array(z.string()).min(10).optional(),
  vilarejos: z.array(z.string()).min(1).optional(),
  silabas: SilabasSchema.optional(),
});

export const NomesSchema = z.object({ linguas: z.record(id, LinguaSchema) });

const cor = z.string().regex(/^#[0-9a-f]{6}$/i);

/**
 * Um povo: língua, aparência (tons de pele e de cabelo de onde se sorteia a de cada pessoa)
 * e cultura, que só muda o peso de sorteio dos traços de personalidade (nunca dos defeitos).
 */
export const PovoSchema = z.object({
  id,
  nome: z.string(),
  adjetivo: z.string(),
  lingua: id,
  descricao: z.string(),
  pele: z.array(cor).min(1),
  cabelo: z.array(cor).min(1),
  cultura: z.record(id, z.number().positive()).default({}),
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
export type LembrancaDef = z.infer<typeof LembrancaSchema>;
export type CriseDef = z.infer<typeof CriseSchema>;
export type DoencaDef = z.infer<typeof DoencaSchema>;
export type TipoCrise = (typeof TIPOS_CRISE)[number];
export type Lembranca = (typeof LEMBRANCAS_DO_CODIGO)[number];
export type Efeito = z.infer<typeof EfeitoSchema>;
export type TracoDef = z.infer<typeof TracoSchema>;
export type Config = z.infer<typeof ConfigSchema>;
export type Nomes = z.infer<typeof NomesSchema>;
export type LinguaDef = z.infer<typeof LinguaSchema>;
export type PovoDef = z.infer<typeof PovoSchema>;
export type Textos = z.infer<typeof TextosSchema>;
