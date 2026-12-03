import { describe, expect, it } from 'vitest';
import { defaultGameData, RAW_DATA } from './bundle';
import { DataError, loadGameData } from './load';

describe('dados', () => {
  it('todos os JSON oficiais são válidos', () => {
    const d = defaultGameData();
    expect(d.profissoes.length).toBeGreaterThanOrEqual(15);
    expect(d.itens.length).toBeGreaterThanOrEqual(25);
    expect(d.tracos.length).toBeGreaterThanOrEqual(20);
  });

  it('acusa referência a item inexistente', () => {
    const receitas = structuredClone(RAW_DATA.receitas) as { entradas?: Record<string, number> }[];
    receitas[7]!.entradas = { unobtainium: 1 };
    expect(() => loadGameData({ ...RAW_DATA, receitas })).toThrow(/unobtainium/);
  });

  it('acusa item que ninguém produz ("tudo é feito por alguém")', () => {
    const itens = [...(RAW_DATA.itens as object[]), { id: 'diamante', nome: 'Diamante', categoria: 'bruto' }];
    expect(() => loadGameData({ ...RAW_DATA, itens })).toThrow(/ninguém produz "diamante"/);
  });

  it('um defeito novo é só uma entrada de JSON', () => {
    const tracos = [
      ...(RAW_DATA.tracos as object[]),
      {
        id: 'sonambulo', nome: 'Sonâmbulo', categoria: 'defeito', descricao: 'Dorme mal.',
        efeitos: [{ tipo: 'multDecaimento', necessidade: 'energia', valor: 1.5 }],
      },
    ];
    expect(loadGameData({ ...RAW_DATA, tracos }).traco.get('sonambulo')?.nome).toBe('Sonâmbulo');
  });

  it('acusa tipo de efeito desconhecido', () => {
    const tracos = [
      ...(RAW_DATA.tracos as object[]),
      { id: 'x', nome: 'X', categoria: 'defeito', descricao: '', efeitos: [{ tipo: 'voar', valor: 1 }] },
    ];
    expect(() => loadGameData({ ...RAW_DATA, tracos })).toThrow(DataError);
  });
});
