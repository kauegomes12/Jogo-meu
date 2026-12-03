import { z } from 'zod';
import {
  ConfigSchema, ItemSchema, MundoSchema, NecessidadeSchema, NomesSchema, ProfissaoSchema, ReceitaSchema,
  TextosSchema, TracoSchema,
  type Config, type ItemDef, type MundoConfig, type NecessidadeDef, type Nomes, type ProfissaoDef,
  type ReceitaDef, type Textos, type TracoDef,
} from './schema';

export interface RawData {
  mundo: unknown;
  config: unknown;
  itens: unknown;
  profissoes: unknown;
  receitas: unknown;
  necessidades: unknown;
  tracos: unknown;
  nomes: unknown;
  textos: unknown;
}

export interface GameData {
  mundo: MundoConfig;
  config: Config;
  nomes: Nomes;
  textos: Textos;
  itens: ItemDef[];
  profissoes: ProfissaoDef[];
  receitas: ReceitaDef[];
  necessidades: NecessidadeDef[];
  tracos: TracoDef[];
  item: Map<string, ItemDef>;
  profissao: Map<string, ProfissaoDef>;
  receita: Map<string, ReceitaDef>;
  necessidade: Map<string, NecessidadeDef>;
  traco: Map<string, TracoDef>;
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
  const nomes = parse(NomesSchema, raw.nomes, 'nomes.json', errors);
  const textos = parse(TextosSchema, raw.textos, 'textos.json', errors);
  if (!mundo || !config || !itens || !profissoes || !receitas || !necessidades || !tracos || !nomes || !textos) {
    throw new DataError('Dados inválidos:\n' + errors.join('\n'));
  }

  const item = indexById(itens, 'itens.json', errors);
  const profissao = indexById(profissoes, 'profissoes.json', errors);
  const receita = indexById(receitas, 'receitas.json', errors);
  const necessidade = indexById(necessidades, 'necessidades.json', errors);
  const traco = indexById(tracos, 'tracos.json', errors);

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
    if (receitasPorProfissao.get(p.id)!.length === 0) errors.push(`profissoes.json: "${p.id}" não tem nenhuma receita`);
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
          needNec(e.necessidade, where);
          break;
        case 'necessidadeExtra':
          needNec(e.necessidade, where);
          if (necessidade.get(e.necessidade)?.universal) errors.push(`${where}: "${e.necessidade}" já é universal`);
          break;
        case 'requerItem':
          needItem(e.item, where);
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
  for (const k of Object.keys(config.economia.estoqueInicial)) needItem(k, 'config.json: estoqueInicial');
  for (const k of Object.keys(config.populacao.chancePosseInicial)) {
    if (k !== 'ferramenta') needItem(k, 'config.json: chancePosseInicial');
  }

  if (errors.length > 0) throw new DataError('Dados inválidos:\n' + errors.join('\n'));

  return {
    mundo, config, nomes, textos, itens, profissoes, receitas, necessidades, tracos,
    item, profissao, receita, necessidade, traco, receitasPorProfissao, receitasQueProduzem,
  };
}
