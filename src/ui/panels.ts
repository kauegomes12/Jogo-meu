/** Painéis HTML: pessoa selecionada, economia, lista de gente. Só leem o snapshot. */
import type { GameData } from '../engine/data/load';
import { computeMods } from '../engine/context';
import { isBlocked, type EconomyRow } from '../engine/economy';
import { crisisThreshold, moodParts } from '../engine/mood';
import type { Civ, Settlement, SimState } from '../engine/types';
import { itemName } from '../text/format';
import { itemIconUrl } from './art';

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function civLink(c: Civ | undefined): string {
  if (!c) return '?';
  return `<a class="civ" data-civ="${c.id}">${esc(c.name)}</a>`;
}

function bar(label: string, v: number, title = ''): string {
  const pct = Math.round(v * 100);
  const cls = v < 0.25 ? 'low' : v < 0.5 ? 'mid' : '';
  return `<div class="bar" title="${esc(title)}"><span>${label}</span><div class="track"><div class="fill ${cls}" style="width:${pct}%"></div></div><span class="v">${pct}%</span></div>`;
}

function stockList(data: GameData, s: Record<string, number>): string {
  const keys = Object.keys(s).filter((k) => s[k]! > 0);
  if (keys.length === 0) return '<span class="empty">nada</span>';
  return keys.map((k) => `${s[k]} ${esc(itemName(data, k))}`).join(', ');
}

/** Cabeçalho da pessoa (nome e seletor de ofício). Só é refeito quando muda a pessoa ou o ofício. */
export function personHeader(data: GameData, c: Civ, portrait: string): string {
  const options = data.profissoes
    .map((p) => `<option value="${p.id}" ${p.id === c.profession ? 'selected' : ''}>${esc(p.nome)}</option>`)
    .join('');
  const status = c.alive
    ? ''
    : c.departed !== undefined
      ? '<div class="dead">Foi embora do vilarejo</div>'
      : `<div class="dead">Morreu de ${esc(c.death?.cause ?? '?')}</div>`;
  return `
    <div class="person-top"><img class="portrait" src="${portrait}" alt="" /><div>
    <h2>${esc(c.name)}</h2>
    <div class="sub">${esc(data.profissao.get(c.profession)?.nome ?? '')} · <span title="${esc(data.povo.get(c.povo)?.descricao ?? '')}">${esc(data.povo.get(c.povo)?.adjetivo ?? c.povo)}</span></div>
    ${status}</div></div>
    <div class="row"><span>Ofício</span>
      <select id="prof-select" ${c.alive ? '' : 'disabled'} title="Mudar o ofício desta pessoa">${options}</select>
    </div>`;
}

export function personBody(data: GameData, state: SimState, c: Civ): string {
  const prof = data.profissao.get(c.profession);
  const passion = data.profissao.get(c.passion);
  const skill = Math.round((c.skills[c.profession] ?? 0) * 100);
  const traits = c.traits
    .map((t) => data.traco.get(t))
    .filter((t) => t !== undefined)
    .map((t) => `<span class="chip ${t.categoria}" title="${esc(t.descricao)}">${esc(t.nome)}</span>`)
    .join('');

  let doing = '<span class="empty">—</span>';
  if (c.alive && c.task) {
    const action = data.textos.acoes[c.task.action] ?? c.task.action;
    const why = data.textos.motivos[c.task.reason] ?? c.task.reason;
    let what = '';
    if (c.task.recipe) {
      const r = data.receita.get(c.task.recipe);
      const out = r ? Object.keys(r.saidas)[0]! : '';
      const rp = r ? data.profissao.get(r.profissao) : undefined;
      what = ` — ${esc(itemName(data, out))}${rp && rp.id !== c.profession ? ` (como ${esc(rp.nome.toLowerCase())})` : ''}`;
    }
    if (c.task.target !== undefined) {
      const who = state.civs.find((o) => o.id === c.task!.target);
      if (who) what += ` — ${civLink(who)}`;
    }
    doing = `<div><b>${esc(action)}</b>${what}</div><div class="why">porque ${esc(why)}</div>`;
  }

  // Humor: barra, alertas (crise, doença, inspiração) e de onde vem cada ponto.
  const mods = computeMods(c.traits, data);
  const thr = crisisThreshold(data, mods);
  const mood = Math.round(c.mood);
  const moodCls = c.mood < thr ? 'low' : c.mood < data.config.humor.limiarAlerta ? 'mid' : '';
  const flags: string[] = [];
  if (c.crisis) {
    const cr = data.crise.get(c.crisis.id);
    flags.push(`<div class="flag bad">Em crise: ${esc(cr?.nome ?? c.crisis.id)} — por causa de: ${esc(c.crisis.reason)}</div>`);
  } else if (c.alive && c.mood < thr) {
    flags.push(`<div class="flag bad">À beira de uma crise (abaixo de ${Math.round(thr)})</div>`);
  }
  if (c.disease) {
    const d = data.doenca.get(c.disease.id);
    flags.push(`<div class="flag sick">Doente: ${esc(d?.nome ?? c.disease.id)} ${c.disease.treated ? '(tratada, melhorando)' : '(sem tratamento)'}</div>`);
  }
  if (c.inspiredUntil !== undefined) flags.push('<div class="flag good">Inspirado: trabalha bem mais rápido</div>');
  const cart = c.away !== undefined ? state.carts.find((k) => k.id === c.away) : undefined;
  if (cart) {
    const other = state.settlements.find((s) => s.id === cart.dest)?.name ?? '?';
    const days = Math.max(0, (cart.arrive - state.tick) / data.config.tempo.ticksPorDia).toFixed(1);
    const what = cart.kind === 'tributo' ? `levando o tributo ao rei em ${esc(other)}` : `de carroça, comprando em ${esc(other)}`;
    const when = cart.leg === 'ida' ? `chega lá em ${days} dias` : `volta para casa em ${days} dias`;
    flags.push(`<div class="flag">Na estrada: ${what} — ${when}</div>`);
  }
  if (c.jail) {
    const days = Math.max(0, (c.jail.until - state.tick) / data.config.tempo.ticksPorDia);
    flags.push(`<div class="flag bad">Preso na cadeia: sai em ${days.toFixed(1)} dias</div>`);
  }
  if (prof?.tags.includes('guarda')) {
    const was = c.prevProfession ? data.profissao.get(c.prevProfession)?.nome.toLowerCase() : undefined;
    flags.push(`<div class="flag good">Guarda do senhor: ${data.config.lei.salarioGuarda} moedas por dia${was ? ` (era ${esc(was)})` : ''}</div>`);
  }
  if ((c.crimes ?? 0) > 0) {
    const realm = state.realms.find((r) => r.id === state.settlements.find((s) => s.id === c.settlement)?.realm);
    const limit = realm ? data.politicas.reino.leis.justica.niveis[realm.laws.justica] : undefined;
    flags.push(`<div class="flag bad">Pego roubando ${c.crimes} ${c.crimes === 1 ? 'vez' : 'vezes'}${limit ? ` (na ${limit}ª, é expulso)` : ''}</div>`);
  }
  const house = state.buildings.find((b) => b.id === c.home);
  const fam = state.families.find((f) => f.id === c.family);
  const s0 = state.settlements.find((s) => s.id === c.settlement) ?? state.settlements[0]!;
  const famSize = fam ? Math.max(1, fam.members.filter((id) => state.civs.find((o) => o.id === id)?.alive).length) : 1;
  const wealth = fam && s0.medianWealth > 0 ? fam.money / famSize / s0.medianWealth : undefined;
  const parts = moodParts(data, mods, c, house && (house.kind === 'casa' || house.kind === 'solar') ? (house.comfort ?? 0) : undefined, wealth, s0.folk)
    .filter((p) => Math.abs(p.value) >= 0.5)
    .sort((a, b) => a.value - b.value)
    .map((p) => `<div class="mp ${p.value < 0 ? 'neg' : 'pos'}"><span>${esc(p.label)}</span><b>${p.value > 0 ? '+' : ''}${Math.round(p.value)}</b></div>`)
    .join('');
  const moodHtml = `
    <div class="bar" title="Abaixo de ${Math.round(thr)} pode entrar em crise"><span>Humor</span><div class="track"><div class="fill ${moodCls}" style="width:${mood}%"></div><i class="thr" style="left:${Math.round(thr)}%"></i></div><span class="v">${mood}</span></div>
    ${flags.join('')}
    <div class="moodparts"><div class="mp"><span>Base</span><b>${data.config.humor.base}</b></div>${parts}</div>`;

  const needs = data.necessidades
    .filter((n) => c.needs[n.id] !== undefined)
    .map((n) => bar(n.nome, c.needs[n.id]!, n.id === 'calor' ? 'Cai no frio fora de casa ou em casa sem lenha' : ''))
    .join('');

  const possessions = c.possessions.length
    ? c.possessions
        .map((p) => {
          const it = data.item.get(p.item);
          const pct = it?.durabilidade ? Math.round((p.dur / it.durabilidade) * 100) : 100;
          return `${esc(it?.nome ?? p.item)} <span class="sub">(${pct}%)</span>`;
        })
        .join(', ')
    : '<span class="empty">nenhuma</span>';

  const missing: string[] = [];
  if (prof?.ferramenta && !c.possessions.some((p) => p.item === prof.ferramenta)) {
    missing.push(`sem ${esc(itemName(data, prof.ferramenta))}: rende metade`);
  }
  for (const t of c.traits) {
    for (const e of data.traco.get(t)?.efeitos ?? []) {
      if (e.tipo === 'requerItem' && !c.possessions.some((p) => p.item === e.item)) {
        missing.push(`sem ${esc(itemName(data, e.item))}: rende ${Math.round(e.multSem * 100)}%`);
      }
    }
  }

  const home = house;
  const soc = data.config.social;
  const ties = c.ties
    .filter((t) => t.v >= soc.amizade || t.v <= soc.rivalidade)
    .sort((a, b) => b.v - a.v)
    .map((t) => {
      const o = state.civs.find((x) => x.id === t.id);
      const gone = o && !o.alive ? (o.departed !== undefined ? ' (foi embora)' : ' (morreu)') : '';
      return `<div class="tie ${t.v > 0 ? 'friend' : 'rival'}">${t.v > 0 ? 'Amigo' : 'Rival'}: ${civLink(o)}${gone}</div>`;
    })
    .join('');
  const mates = home?.residents.filter((r) => r !== c.id).map((r) => civLink(state.civs.find((o) => o.id === r))) ?? [];

  return `
    <div class="sub">Paixão: ${esc(passion?.nome ?? '?')}${c.passion === c.profession ? ' ♥' : ''} · perícia no ofício ${skill}%</div>
    <div class="chips">${traits}</div>
    <h3>Agora</h3>
    <div class="doing">${doing}</div>
    ${c.alive ? `<h3>Humor</h3>${moodHtml}` : ''}
    <h3>Estado</h3>
    ${needs}
    ${bar('Saúde', c.health)}
    <h3>Posses</h3>
    <div>${possessions}</div>
    ${missing.length ? `<div class="sub" style="color:var(--bad)">${missing.join(' · ')}</div>` : ''}
    <h3>Família ${esc(fam?.lord ? 'do senhor' : fam?.name ?? '')}</h3>
    <div>Dinheiro: <b>${fam?.money ?? 0}</b> moedas${fam?.lodging ? ` · hospedado na taverna (${fam.lodging.perDay}/dia) enquanto a casa fica pronta` : fam?.rent ? ` · aluguel ${fam.rent.perDay}/dia${fam.rent.unpaid ? ` (${fam.rent.unpaid} dias atrasado)` : ''}` : home && home.owner === fam?.id ? ' · casa própria' : ''}</div>
    <div>Despensa: ${stockList(data, fam?.stock ?? {})}</div>
    <div>Lenha: ${home ? home.fuel.toFixed(1) : '?'} · móveis ${home?.comfort ?? 0}/${data.config.conforto.moveisPorCasa} · mora com ${mates.length ? mates.join(', ') : 'ninguém'}</div>
    <h3>Amigos e rivais</h3>
    ${ties || '<div class="empty">ninguém ainda — laços nascem de conversas</div>'}`;
}

const GROUPS: [string, string[]][] = [
  ['Comida e bebida', ['comida', 'bebida']],
  ['Lenha, higiene e remédio', ['combustivel', 'higiene', 'remedio']],
  ['Casa e capela', ['mobilia', 'culto']],
  ['Bens duráveis', ['ferramenta', 'vestuario', 'acessorio']],
  ['Insumos', ['insumo']],
  ['Matérias-primas', ['bruto']],
];

export function economyPanel(data: GameData, state: SimState, s: Settlement, rows: EconomyRow[]): string {
  const byItem = new Map(rows.map((r) => [r.item, r]));
  const food = Object.keys(s.stock).reduce((a, k) => a + (s.stock[k]! * (data.item.get(k)?.nutricao ?? 0)), 0);
  const fuel = Object.keys(s.stock).reduce((a, k) => a + (s.stock[k]! * (data.item.get(k)?.combustivel ?? 0)), 0);
  const tFood = s.targets['cat:comida'] ?? 0;
  const tFuel = s.targets['cat:combustivel'] ?? 0;
  const lord = state.families.find((f) => f.lord);
  const fams = state.families.filter((f) => !f.gone && !f.lord && f.members.length > 0).sort((a, b) => b.money - a.money);
  const total = state.families.reduce((a, f) => a + f.money, 0);
  const richest = fams.slice(0, 3).map((f) => `${esc(f.name)} ${f.money}`).join(', ');
  const ownedByLord = (item: string) => (s.lots[item] ?? []).reduce((a, l) => a + (l.f === lord?.id ? l.q : 0), 0);
  let html = `
    <h3>Dinheiro</h3>
    <div class="row"><span>Moedas no vilarejo</span><b>${total}</b></div>
    <div class="row"><span>Cofre do senhor</span><b>${lord?.money ?? 0}</b></div>
    <div class="row"><span>Família do meio (por pessoa)</span><b>${s.medianWealth}</b></div>
    <div class="row"><span>Famílias quase sem dinheiro</span><b>${fams.filter((f) => f.money < 20).length} de ${fams.length}</b></div>
    <div class="row"><span>Mais ricas</span><b>${richest || '—'}</b></div>
    <p class="sub">Cada família vende o que produz na feira. O senhor cobra uma taxa de cada venda e a talha sobre o dinheiro parado, compra o que encalha e dá esmola aos mais pobres.</p>
    <h3>Feira</h3>
    <div class="row"><span>Comida à venda (em refeições)</span><b>${Math.round(food * 2)} / meta ${Math.round(tFood * 2)}</b></div>
    <div class="row"><span>Lenha à venda (valor de queima)</span><b>${Math.round(fuel)} / meta ${Math.round(tFuel)}</b></div>
    <p class="sub">A meta sobe no verão e no outono para o vilarejo estocar para o inverno. O preço sobe quando falta e cai quando sobra.</p>
    <table><thead><tr><th>Item</th><th class="num" title="À venda (quanto disso é do senhor)">À venda</th><th class="num">Preço</th><th class="num">Meta</th><th>Falta</th><th>Situação</th></tr></thead><tbody>`;
  for (const [label, cats] of GROUPS) {
    html += `<tr class="group"><td colspan="6">${label}</td></tr>`;
    for (const it of data.itens.filter((i) => cats.includes(i.categoria))) {
      const r = byItem.get(it.id);
      if (!r) continue;
      const food = it.categoria === 'comida';
      const status = r.status === 'ok' ? '' : r.status === 'em produção' ? `${r.workers} produzindo` : r.status;
      const alert = isBlocked(r);
      const lordQ = ownedByLord(it.id);
      const price = s.prices[it.id] ?? 0;
      html += `<tr><td><img class="icon" src="${itemIconUrl(it.id)}" alt="" />${esc(it.nome)}</td><td class="num" title="${lordQ} do senhor">${r.stock}${lordQ > 0 && lordQ < r.stock ? `<span class="sub"> (${lordQ})</span>` : ''}</td><td class="num">${price < 10 ? price.toFixed(1) : Math.round(price)}</td><td class="num">${food ? '—' : r.target}</td>
        <td><span class="short"><i style="width:${Math.round(r.shortage * 100)}%"></i></span></td>
        <td class="status ${alert ? 'alert' : ''}">${esc(status)}</td></tr>`;
    }
  }
  html += '</tbody></table><h3>Ofícios</h3><table><thead><tr><th>Ofício</th><th class="num">Pessoas</th><th class="num">No ofício agora</th></tr></thead><tbody>';
  for (const p of data.profissoes) {
    const people = state.civs.filter((c) => c.alive && c.profession === p.id);
    const working = people.filter((c) => c.task?.action === 'trabalhar').length;
    html += `<tr><td><span class="dot" style="background:${p.cor}"></span>${esc(p.nome)}</td><td class="num">${people.length}</td><td class="num">${working}</td></tr>`;
  }
  return html + '</tbody></table>';
}

/** Painel do senhor: quem governa, impostos (que o jogador pode fixar), contas, guarda e cadeia. */
export function lordPanel(data: GameData, state: SimState, s: Settlement, lotCount = 0): string {
  const realm = state.realms.find((r) => r.id === s.realm);
  const cap = realm ? data.politicas.reino.leis.teto.niveis[realm.laws.teto]! : 2;
  const lordFam = state.families.find((f) => f.lord);
  const lord = state.civs.find((c) => c.alive && c.family === lordFam?.id && data.profissao.get(c.profession)?.tags.includes('nobre'));
  const mods = lord ? computeMods(lord.traits, data) : undefined;
  const traits = (lord?.traits ?? [])
    .map((t) => data.traco.get(t))
    .filter((t) => t !== undefined)
    .map((t) => `<span class="chip ${t.categoria}" title="${esc(t.descricao)}">${esc(t.nome)}</span>`)
    .join('');
  const style: string[] = [];
  if (mods) {
    if (mods.lord.imposto > 0) style.push('gosta de cobrar impostos altos');
    if (mods.lord.imposto < 0) style.push('prefere impostos baixos');
    if (mods.lord.esmola < 1) style.push('dá pouca esmola');
    if (mods.lord.esmola > 1) style.push('dá muita esmola');
    if (mods.lord.dizimo > 0) style.push('quer um dízimo alto');
    if (mods.lord.dizimo < 0) style.push('não liga para o dízimo');
  }
  const pol = data.politicas;
  const taxes = (['feira', 'talha', 'dizimo'] as const).map((k) => {
    const def = pol.impostos[k];
    const lv = s.policy[k];
    const byPlayer = s.policyByPlayer[k];
    const max = k === 'dizimo' ? 2 : cap;
    const opts = [`<option value="auto" ${byPlayer ? '' : 'selected'}>O senhor decide</option>`]
      .concat(pol.niveis.map((n, i) => `<option value="${i}" ${byPlayer && lv === i ? 'selected' : ''} ${i > max ? 'disabled' : ''}>${esc(n)} (${Math.round((def.niveis[i] ?? 0) * 100)}%)${i > max ? ' — acima do teto do reino' : ''}</option>`))
      .join('');
    return `<div class="row" title="${esc(def.descricao)}"><span>${esc(def.nome)}: <b>${esc(pol.niveis[lv] ?? '?')}</b> (${Math.round((def.niveis[lv] ?? 0) * 100)}%)</span>
      <select class="policy-select" data-key="${k}">${opts}</select></div>`;
  }).join('');
  const L = (k: string) => s.ledger[k] ?? 0;
  const spent = (k: string) => (L(k) > 0 ? `−${L(k)}` : '0');
  const guards = state.civs.filter((c) => c.alive && data.profissao.get(c.profession)?.tags.includes('guarda'));
  const spear = data.profissoes.find((p) => p.tags.includes('guarda'))?.ferramenta;
  const guardList = guards.map((g) => `<div>${civLink(g)}${spear && !g.possessions.some((p) => p.item === spear) ? ' <span class="sub">(sem lança)</span>' : ''}${g.prevProfession ? ` <span class="sub">— era ${esc(data.profissao.get(g.prevProfession)?.nome.toLowerCase() ?? '')}</span>` : ''}</div>`).join('');
  const prisoners = state.civs.filter((c) => c.alive && c.jail);
  const prisonList = prisoners.map((c) => `<div>${civLink(c)} <span class="sub">— sai em ${Math.max(0, (c.jail!.until - state.tick) / data.config.tempo.ticksPorDia).toFixed(1)} dias · ${c.crimes ?? 0}ª vez</span></div>`).join('');
  const ev = (t: string) => state.eventsByType[t] ?? 0;
  const church = s.church !== undefined ? state.families.find((f) => f.id === s.church) : undefined;
  // Obras e casas.
  const famName = (id: number) => {
    const f = state.families.find((x) => x.id === id);
    return !f ? '' : f.lord ? ' do senhor' : ` dos ${esc(f.name)}`;
  };
  const obras = state.obras.map((o) => {
    const pct = Math.floor(Math.min(1, o.done / o.total) * 100);
    const missing = Object.entries(data.config.construcao.materiais)
      .map(([it, q]) => [it, q - (o.have[it] ?? 0)] as const).filter(([, q]) => q > 0)
      .map(([it, q]) => `${q} ${esc((data.item.get(it)?.nome ?? it).toLowerCase())}`);
    const why = o.purpose === 'morar' ? 'para morar' : 'para vender ou alugar';
    return `<div>Casa${famName(o.owner)} <span class="sub">(${why})</span> · <b>${pct}%</b>${missing.length ? ` <span class="sub">— falta ${missing.join(', ')}</span>` : ''}</div>`;
  }).join('');
  const emptyH = state.buildings.filter((b) => b.kind === 'casa' && b.residents.length === 0).length;
  const newH = state.buildings.filter((b) => b.lot !== undefined).length;
  const usedLots = new Set([...state.buildings.filter((b) => b.lot !== undefined).map((b) => b.lot), ...state.obras.map((o) => o.lot)]);
  const lodgers = state.families.filter((f) => !f.gone && f.lodging);
  const nameOf = (id: number) => esc(state.settlements.find((x) => x.id === id)?.name ?? '?');
  const tpd = data.config.tempo.ticksPorDia;
  const carts = state.carts.filter((k) => k.home === s.id).map((k) => {
    const who = state.civs.find((c) => c.id === k.civ);
    const days = Math.max(0, (k.arrive - state.tick) / tpd).toFixed(1);
    const what = k.kind === 'tributo' ? `tributo (${k.money} moedas) para ${nameOf(k.dest)}` : `compra em ${nameOf(k.dest)}`;
    const when = k.leg === 'ida' ? `chega lá em ${days} dias` : `volta em ${days} dias`;
    return `<div>${what} <span class="sub">— ${who ? civLink(who) : 'carroceiro'}, ${when}</span></div>`;
  }).join('');
  const ways = state.roads.filter((r) => r.a === s.id || r.b === s.id).map((r) => {
    const road = r.trips >= data.config.comercio.viagensEstrada;
    return `<div>${nameOf(r.a === s.id ? r.b : r.a)} <span class="sub">— ${road ? 'estrada' : 'trilha'}, ${r.trips} ${r.trips === 1 ? 'viagem' : 'viagens'}</span></div>`;
  }).join('');
  return `
    <h3>Quem governa</h3>
    <div>${lord ? civLink(lord) : '<span class="empty">ninguém</span>'} · cofre <b>${lordFam?.money ?? 0}</b> moedas <span class="sub">(guarda ${data.config.dinheiro.reservaSenhor} de reserva)</span></div>
    <div class="chips">${traits}</div>
    <div class="sub">${style.length ? 'Por ser assim, ' + esc(style.join(', ')) + '.' : 'Governa sem exageros.'} Com o cofre baixo, sobe os impostos; com o cofre cheio, baixa.</div>
    ${realm ? `<div class="sub">Responde ao <a href="#" data-tab-link="reino">${esc(realm.name)}</a>${realm.capital === s.id ? ' (este senhor é o rei)' : ''}: manda ao rei ${Math.round(data.politicas.reino.leis.tributo.niveis[realm.laws.tributo]! * 100)}% dos impostos a cada estação.</div>` : ''}
    <h3>Impostos</h3>
    ${taxes}
    <p class="sub">Escolha um nível para fixar o imposto; "O senhor decide" devolve a escolha a ele.${cap < 2 ? ` O teto do reino não deixa cobrar acima de "${esc(pol.niveis[cap] ?? '')}".` : ''}</p>
    <h3>Contas desde a fundação</h3>
    <div class="row"><span>Taxa da feira (para o senhor)</span><b>${L('feira')}</b></div>
    <div class="row"><span>Talha (para o senhor)</span><b>${L('talha')}</b></div>
    ${realm && realm.capital !== s.id ? `<div class="row"><span>Tributo mandado ao rei</span><b>${spent('tributo')}</b></div>` : ''}
    <div class="row"><span>Dízimo (para a igreja)</span><b>${L('dizimo')}</b></div>
    <div class="row"><span>Salários da guarda</span><b>${spent('guarda')}</b></div>
    <div class="row"><span>Esmola do senhor</span><b>${spent('esmola')}</b></div>
    <div class="row"><span>Compras fora (o que ninguém faz aqui)</span><b>${spent('compras')}</b></div>
    <div class="row"><span>Fretes (salário dos carroceiros)</span><b>${spent('fretes')}</b></div>
    <div class="row"><span>Compras dos mercadores da feira grande</span><b>${spent('mercadores')}</b></div>
    <div class="row"><span>Esmola da igreja</span><b>${spent('esmola_igreja')}</b></div>
    <div class="row"><span>Igreja (família do sacerdote)</span><b>${church ? `${esc(church.name)} · ${church.money}` : '—'}</b></div>
    <h3>Carroças na estrada</h3>
    ${carts || '<div class="empty">nenhuma — o senhor manda a carroça quando falta algo que ninguém faz aqui, e o tributo vai ao rei de carroça</div>'}
    <h3>Caminhos</h3>
    ${ways || '<div class="empty">nenhum caminho percorrido ainda</div>'}
    <p class="sub">Com ${data.config.comercio.viagensEstrada} viagens, a trilha vira estrada e a viagem fica mais rápida.</p>
    <h3>Guarda (${guards.length})</h3>
    ${guardList || '<div class="empty">nenhum guarda — o senhor contrata quando o vilarejo cresce e o cofre aguenta</div>'}
    <h3>Cadeia (${prisoners.length})</h3>
    ${prisonList || '<div class="empty">ninguém preso</div>'}
    <div class="row"><span>Roubos e furtos</span><b>${ev('roubo') + ev('furto_armazem') + ev('crise_furto')}</b></div>
    <div class="row"><span>Presos pela guarda</span><b>${ev('preso') + ev('expulso')}</b></div>
    <div class="row"><span>Subornos aceitos</span><b>${ev('suborno')}</b></div>
    <div class="row"><span>Guarda fingiu não ver</span><b>${ev('guarda_ignorou')}</b></div>
    <div class="row"><span>Expulsos do vilarejo</span><b>${ev('expulso')}</b></div>
    <h3>Obras (${state.obras.length})</h3>
    ${obras || '<div class="empty">nenhuma obra — quando forasteiros procuram casa e não há casa vazia, o senhor ou uma família rica encomenda uma</div>'}
    <div class="row"><span>Casas vazias</span><b>${emptyH}</b></div>
    <div class="row"><span>Casas novas construídas</span><b>${newH}</b></div>
    <div class="row"><span>Lotes livres</span><b>${Math.max(0, lotCount - usedLots.size)}</b></div>
    ${lodgers.length ? `<div class="row"><span>Hospedados na taverna</span><b>${lodgers.map((f) => esc(f.name)).join(', ')}</b></div>` : ''}`;
}

export function peopleList(data: GameData, state: SimState, filter: string): string {
  const f = filter.trim().toLowerCase();
  // Os mais infelizes primeiro (quem está perto de uma crise); quem morreu ou foi embora no fim.
  const items = state.civs
    .slice()
    .sort((a, b) => Number(b.alive) - Number(a.alive) || a.mood - b.mood || a.id - b.id)
    .filter((c) => {
      if (!f) return true;
      const prof = data.profissao.get(c.profession)?.nome ?? '';
      const traits = c.traits.map((t) => data.traco.get(t)?.nome ?? '').join(' ');
      return `${c.name} ${prof} ${traits}`.toLowerCase().includes(f);
    })
    .map((c) => {
      const p = data.profissao.get(c.profession);
      const defect = c.traits.map((t) => data.traco.get(t)).find((t) => t?.categoria === 'defeito');
      const gone = c.departed !== undefined ? ' · foi embora' : c.alive ? '' : ' · morto';
      const mood = c.alive ? `<span class="mood ${c.crisis ? 'bad' : c.mood < data.config.humor.limiarAlerta ? 'mid' : ''}" title="Humor">${Math.round(c.mood)}</span>` : '';
      const tags = `${c.crisis ? ' · em crise' : ''}${c.disease ? ' · doente' : ''}`;
      return `<li data-civ="${c.id}">${mood}<span class="dot" style="background:${p?.cor}"></span>${esc(c.name)} <span class="sub">— ${esc(p?.nome ?? '')}, ${esc(defect?.nome.toLowerCase() ?? '')}${tags}${gone}</span></li>`;
    })
    .join('');
  return `<ul>${items || '<li class="empty">ninguém</li>'}</ul>`;
}

/**
 * Painel do reino do vilarejo visto: rei, leis (que o jogador pode fixar), vilarejos do reino com
 * moradores e tributo, e os outros reinos do mundo. Tocar num vilarejo entra nele.
 */
export function realmPanel(data: GameData, state: SimState, s: Settlement, names: Map<number, string>): string {
  const realm = state.realms.find((r) => r.id === s.realm);
  if (!realm) return '<p class="empty">Este vilarejo não responde a nenhum reino.</p>';
  const capital = state.settlements.find((x) => x.id === realm.capital);
  const lordFam = state.families.find((f) => f.lord);
  const kingHere = realm.capital === s.id ? state.civs.find((c) => c.alive && c.family === lordFam?.id && data.profissao.get(c.profession)?.tags.includes('nobre')) : undefined;
  const king = kingHere ? civLink(kingHere) : esc(capital?.lord ? names.get(capital.lord) ?? 'o senhor de ' + (capital?.name ?? '?') : 'o senhor de ' + (capital?.name ?? '?'));
  const leis = data.politicas.reino.leis;
  const laws = (['tributo', 'teto', 'justica'] as const).map((k) => {
    const def = leis[k];
    const lv = realm.laws[k];
    const byPlayer = realm.lawsByPlayer[k];
    const what = (i: number) => k === 'tributo' ? `${Math.round(def.niveis[i]! * 100)}% dos impostos`
      : k === 'teto' ? `até ${data.politicas.niveis[def.niveis[i]!] ?? '?'}`
        : `expulso na ${def.niveis[i]}ª vez`;
    const opts = [`<option value="auto" ${byPlayer ? '' : 'selected'}>O rei decide</option>`]
      .concat(def.nomesNiveis.map((n, i) => `<option value="${i}" ${byPlayer && lv === i ? 'selected' : ''}>${esc(n)} (${esc(what(i))})</option>`))
      .join('');
    return `<div class="row" title="${esc(def.descricao)}"><span>${esc(def.nome)}: <b>${esc(def.nomesNiveis[lv] ?? '?')}</b> <span class="sub">(${esc(what(lv))})</span></span>
      <select class="law-select" data-key="${k}">${opts}</select></div>
      <div class="sub">${esc(def.descricao)}</div>`;
  }).join('');
  const pop = (x: Settlement) => Object.values(x.folk).reduce((a, n) => a + n, 0);
  const povo = (id: string) => data.povo.get(id)?.nome ?? id;
  const alive = state.settlements.filter((x) => x.ruin === undefined);
  const villages = alive.filter((x) => x.realm === realm.id).map((x) => {
    const role = (x.id === realm.capital ? '♛ capital' : `vassalo · tributo pago ${x.ledger.tributo ?? 0}`) +
      (x.founded ? ` · aldeia fundada por gente de ${esc(state.settlements.find((o) => o.id === x.founded!.from)?.name ?? '?')}` : '');
    const cur = x.id === s.id ? ' <span class="sub">(você está aqui)</span>' : '';
    return `<div class="row"><span><a href="#" data-village="${x.id}">${esc(x.name)}</a>${cur}</span><b>${pop(x)} moradores · ${role}</b></div>`;
  }).join('');
  const others = state.realms.filter((r) => r.id !== realm.id && r.end === undefined).map((r) => {
    const vs = alive.filter((x) => x.realm === r.id);
    const links = vs.map((x) => `<a href="#" data-village="${x.id}">${esc(x.name)}</a>`).join(', ');
    return `<div class="row"><span>${esc(r.name)} <span class="sub">(${esc(povo(r.povo))})</span></span><b>${vs.reduce((a, x) => a + pop(x), 0)} pessoas</b></div><div class="sub">${links}</div>`;
  }).join('');
  const ruins = state.settlements.filter((x) => x.ruin !== undefined).map((x) => esc(x.name));
  return `
    <h3>${esc(realm.name)}</h3>
    <div>Rei: ${king} <span class="sub">— o senhor da capital, ${esc(capital?.name ?? '?')}</span></div>
    <div class="row"><span>Povo</span><b>${esc(povo(realm.povo))}</b></div>
    <div class="row"><span>Tributo recebido desde a fundação</span><b>${realm.ledger.tributo ?? 0}</b></div>
    <p class="sub">Cada vilarejo tem seu senhor e decide seus impostos, mas obedece às leis do reino. Se um vilarejo passar a outro reino, segue as leis do reino novo na hora.</p>
    <h3>Leis do reino</h3>
    ${laws}
    <p class="sub">Escolha um nível para fixar a lei; "O rei decide" devolve a escolha a ele. O rei ganancioso cobra mais tributo e pune mais duro; o generoso põe teto nos impostos dos senhores.</p>
    <h3>Vilarejos do reino</h3>
    ${villages}
    <h3>Outros reinos</h3>
    ${others || '<div class="empty">nenhum</div>'}
    ${ruins.length ? `<h3>Ruínas</h3><div class="sub">${ruins.join(', ')}</div>` : ''}
    <p class="sub">Toque no nome de um vilarejo para ir até ele. No mapa do mundo, as cores mostram o território de cada reino: ele cresce com a gente de cada vilarejo, e um vilarejo pequeno cercado por um vizinho muito maior passa ao reino dele. Vilarejos cheios, sem casa para quem chega, fundam aldeias na primavera; vilarejos que se esvaziam viram ruína.</p>`;
}
