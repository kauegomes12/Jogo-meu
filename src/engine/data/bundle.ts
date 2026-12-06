/** Os dados oficiais do jogo, embutidos no bundle (não é I/O em tempo de execução). */
import mundo from '../../../data/mundo.json';
import config from '../../../data/config.json';
import itens from '../../../data/itens.json';
import profissoes from '../../../data/profissoes.json';
import receitas from '../../../data/receitas.json';
import necessidades from '../../../data/necessidades.json';
import tracos from '../../../data/tracos.json';
import lembrancas from '../../../data/lembrancas.json';
import crises from '../../../data/crises.json';
import doencas from '../../../data/doencas.json';
import nomes from '../../../data/nomes.json';
import textos from '../../../data/textos.json';
import politicas from '../../../data/politicas.json';
import povos from '../../../data/povos.json';
import { loadGameData, type GameData, type RawData } from './load';

export const RAW_DATA: RawData = { mundo, config, itens, profissoes, receitas, necessidades, tracos, lembrancas, crises, doencas, nomes, textos, politicas, povos };

let cached: GameData | undefined;
export function defaultGameData(): GameData {
  cached ??= loadGameData(RAW_DATA);
  return cached;
}
