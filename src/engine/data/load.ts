import { z } from 'zod';
import {
  ConfigSchema, CriseSchema, DoencaSchema, ItemSchema, LEMBRANCAS_DO_CODIGO, LembrancaSchema, MundoSchema,
  NecessidadeSchema, NomesSchema, PoliticasSchema, PovoSchema, ProfissaoSchema, ReceitaSchema, TextosSchema, TracoSchema,
  type Config, type CriseDef, type DoencaDef, type ItemDef, type LembrancaDef, type MundoConfig,
  type LinguaDef, type NecessidadeDef, type Politicas, type PovoDef, type ProfissaoDef, type ReceitaDef, type Textos, type TracoDef,
} from './schema';

export interface RawData {
  mundo: unknown;
  config: unknown;
  itens: unknown;
  profissoes: unknown;
  receitas: unknown;
  necessidades: unknown;
  tracos: unknown;
  lembrancas: unknown;
  crises: unknown;
  doencas: unknown;
  nomes: unknown;
  textos: unknown;
  politicas: unknown;
  povos: unknown;
}

export interface GameData {
  mundo: MundoConfig;
  config: Config;
  /** Línguas por id (nomes de pessoas e de lugares). */
  linguas: Map<string, LinguaDef>;
  povos: PovoDef[];
  povo: Map<string, PovoDef>;
  textos: Textos;
  politicas: Politicas;
  itens: ItemDef[];
  profissoes: ProfissaoDef[];
  receitas: ReceitaDef[];
  necessidades: NecessidadeDef[];
  tracos: TracoDef[];
  lembrancas: LembrancaDef[];
  crises: CriseDef[];
  doencas: DoencaDef[];
  item: Map<string, ItemDef>;
  profissao: Map<string, ProfissaoDef>;
  receita: Map<string, ReceitaDef>;
  necessidade: Map<string, NecessidadeDef>;
  traco: Map<string, TracoDef>;
  lembranca: Map<string, LembrancaDef>;
  crise: Map<string, CriseDef>;
  doenca: Map<string, DoencaDef>;
  receitasPorProfissao: Map<string, ReceitaDef[]>;
  receitasQueProduzem: Map<string, ReceitaDef[]>;
}

export class DataError extends Error {}

function parse<T>(schema: z.ZodType<T>, value: unknown, file: string, errors: string[]): T | undefined {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  for (const issue of r.error.issues) {
    errors.push(`${file}: ${issue.path.join('.') || '(raiz)'}: ${issue.message}`);
  }
  return undefined;
}

function indexById<T extends { id: string }>(list: T[], file: string, errors: string[]): Map<string, T> {
  const m = new Map<string, T>();
  for (const it of list) {
    if (m.has(it.id)) errors.push(`${file}: id duplicado "${it.id}"`);
    m.set(it.id, it);
  }
  return m;
}

/** Valida todos os dados (schema + referências cruzadas) e monta índices. Lança DataError com todas as falhas. */
export function loadGameData(raw: RawData): GameData {
  const errors: string[] = [];
  const mundo = parse(MundoSchema, raw.mundo, 'mundo.json', errors);
  const config = parse(ConfigSchema, raw.config, 'config.json', errors);
  const itens = parse(z.array(ItemSchema), raw.itens, 'itens.json', errors);
  const profissoes = parse(z.array(ProfissaoSchema), raw.profissoes, 'profissoes.json', errors);
  const receitas = parse(z.array(ReceitaSchema), raw.receitas, 'receitas.json', errors);
  const necessidades = parse(z.array(NecessidadeSchema), raw.necessidades, 'necessidades.json', errors);
  const tracos = parse(z.array(TracoSchema), raw.tracos, 'tracos.json', errors);
  const lembrancas = parse(z.array(LembrancaSchema), raw.lembrancas, 'lembrancas.json', errors);
  const crises = parse(z.array(CriseSchema), raw.crises, 'crises.json', errors);
  const doencas = parse(z.array(DoencaSchema), raw.doencas, 'doencas.json', errors);
  const nomes = parse(NomesSchema, raw.nomes, 'nomes.json', errors);
  const textos = parse(TextosSchema, raw.textos, 'textos.json', errors);
  const politicas = parse(PoliticasSchema, raw.politicas, 'politicas.json', errors);
  const povos = parse(z.array(PovoSchema).min(1), raw.povos, 'povos.json', errors);
  if (!mundo || !config || !itens || !profissoes || !receitas || !necessidades || !tracos || !lembrancas || !crises || !doencas || !nomes || !textos || !politicas || !povos) {
    throw new DataError('Dados inválidos:\n' + errors.join('\n'));
  }

  const item = indexById(itens, 'itens.json', errors);
  const profissao = indexById(profissoes, 'profissoes.json', errors);
  const receita = indexById(receitas, 'receitas.json', errors);
  const necessidade = indexById(necessidades, 'necessidades.json', errors);
  const traco = indexById(tracos, 'tracos.json', errors);
  const lembranca = indexById(lembrancas, 'lembrancas.json', errors);
  const crise = indexById(crises, 'crises.json', errors);
  const doenca = indexById(doencas, 'doencas.json', errors);
  for (const l of LEMBRANCAS_DO_CODIGO) {
    if (!lembranca.has(l)) errors.push(`lembrancas.json: falta a lembrança "${l}", usada pelo código`);
  }
  if (crises.length === 0) errors.push('crises.json: precisa de pelo menos uma crise');
  if (!doencas.some((d) => d.origem === 'ferimento')) errors.push('doencas.json: precisa de uma doença com origem "ferimento"');
  for (const d of doencas) if (d.dias[1] < d.dias[0]) errors.push(`doencas.json: "${d.id}" tem dias [min, max] invertidos`);

  const needItem = (ref: string, where: string) => {
    if (!item.has(ref)) errors.push(`${where}: item "${ref}" não existe`);
  };
  const needNec = (ref: string, where: string) => {
    if (!necessidade.has(ref)) errors.push(`${where}: necessidade "${ref}" não existe`);
  };

  for (const it of itens) {
    const duravel = it.categoria === 'ferramenta' || it.categoria === 'vestuario' || it.categoria === 'acessorio';
    if (duravel && (it.durabilidade === undefined || it.desgaste === undefined)) {
      errors.push(`itens.json: "${it.id}" é durável e precisa de durabilidade e desgaste`);
    }
    if (it.categoria === 'comida' && it.nutricao === undefined) errors.push(`itens.json: "${it.id}" é comida sem nutricao`);
  }

  const receitasPorProfissao = new Map<string, ReceitaDef[]>();
  const receitasQueProduzem = new Map<string, ReceitaDef[]>();
  for (const p of profissoes) {
    receitasPorProfissao.set(p.id, []);
    if (p.ferramenta !== undefined) {
      const f = item.get(p.ferramenta);
      if (!f) errors.push(`profissoes.json: "${p.id}" usa ferramenta inexistente "${p.ferramenta}"`);
      else if (f.categoria !== 'ferramenta') errors.push(`profissoes.json: "${p.ferramenta}" não é ferramenta`);
    }
  }
  for (const r of receitas) {
    const where = `receitas.json: "${r.id}"`;
    const p = profissao.get(r.profissao);
    if (!p) errors.push(`${where}: profissão "${r.profissao}" não existe`);
    else {
      receitasPorProfissao.get(p.id)!.push(r);
      if (p.local !== undefined && Object.keys(r.entradas).length > 0) {
        errors.push(`${where}: profissão de coleta não pode ter entradas`);
      }
    }
    for (const k of Object.keys(r.entradas)) needItem(k, where);
    for (const k of Object.keys(r.saidas)) {
      needItem(k, where);
      if (!receitasQueProduzem.has(k)) receitasQueProduzem.set(k, []);
      receitasQueProduzem.get(k)!.push(r);
    }
  }
  for (const p of profissoes) {
    if (receitasPorProfissao.get(p.id)!.length === 0 && !p.tags.includes('cargo')) errors.push(`profissoes.json: "${p.id}" não tem nenhuma receita`);
  }
  // Princípio "tudo é feito por alguém": todo item precisa ser produzido por alguma receita.
  for (const it of itens) {
    if (!receitasQueProduzem.has(it.id)) errors.push(`itens.json: ninguém produz "${it.id}" (falta receita)`);
  }

  for (const n of necessidades) {
    if (n.item !== undefined) {
      needItem(n.item, `necessidades.json: "${n.id}"`);
      if (n.restauraPorUnidade === undefined) errors.push(`necessidades.json: "${n.id}" tem item sem restauraPorUnidade`);
    }
  }

  for (const t of tracos) {
    const where = `tracos.json: "${t.id}"`;
    for (const inc of t.incompativel) if (!traco.has(inc)) errors.push(`${where}: incompatível com traço inexistente "${inc}"`);
    for (const e of t.efeitos) {
      switch (e.tipo) {
        case 'multDecaimento':
        case 'multConsumo':
        case 'evitaSair':
        case 'semNecessidade':
          needNec(e.necessidade, where);
          break;
        case 'necessidadeExtra':
          needNec(e.necessidade, where);
          if (necessidade.get(e.necessidade)?.universal) errors.push(`${where}: "${e.necessidade}" já é universal`);
          break;
        case 'requerItem':
          needItem(e.item, where);
          break;
        case 'pesoCrise':
          if (!crise.has(e.crise)) errors.push(`${where}: crise inexistente "${e.crise}"`);
          break;
        default:
          break;
      }
    }
  }
  for (const cat of ['personalidade', 'defeito'] as const) {
    if (!tracos.some((t) => t.categoria === cat)) errors.push(`tracos.json: nenhum traço da categoria "${cat}"`);
  }

  for (const k of Object.keys(config.populacao.profissoesIniciais)) {
    if (!profissao.has(k)) errors.push(`config.json: profissoesIniciais cita profissão inexistente "${k}"`);
  }
  for (const k of config.populacao.profissoesGarantidas) {
    if (!profissao.has(k)) errors.push(`config.json: profissoesGarantidas cita profissão inexistente "${k}"`);
  }
  for (const k of Object.keys(config.economia.estoqueInicial)) needItem(k, 'config.json: estoqueInicial');
  for (const k of Object.keys(config.populacao.chancePosseInicial)) {
    if (k !== 'ferramenta') needItem(k, 'config.json: chancePosseInicial');
  }

  // Línguas: cada tipo de nome vem de uma lista ou das sílabas.
  const linguas = new Map(Object.entries(nomes.linguas));
  for (const [lid, l] of linguas) {
    const lists = [l.masculinos, l.femininos, l.sobrenomes, l.vilarejos];
    if (!l.silabas && lists.some((x) => !x)) errors.push(`nomes.json: a língua "${lid}" precisa de sílabas ou de todas as listas`);
  }
  const povo = indexById(povos, 'povos.json', errors);
  for (const p of povos) {
    const where = `povos.json: "${p.id}"`;
    if (!linguas.has(p.lingua)) errors.push(`${where}: língua "${p.lingua}" não existe em nomes.json`);
    for (const t of Object.keys(p.cultura)) {
      const def = traco.get(t);
      if (!def) errors.push(`${where}: cultura cita traço inexistente "${t}"`);
      else if (def.categoria !== 'personalidade') errors.push(`${where}: cultura só pode mudar traços de personalidade ("${t}" é ${def.categoria})`);
    }
  }

  if (errors.length > 0) throw new DataError('Dados inválidos:\n' + errors.join('\n'));

  return {
    mundo, config, linguas, povos, povo, textos, politicas, itens, profissoes, receitas, necessidades, tracos, lembrancas, crises, doencas,
    item, profissao, receita, necessidade, traco, lembranca, crise, doenca, receitasPorProfissao, receitasQueProduzem,
  };
}
