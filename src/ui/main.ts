/** Interface: liga o worker da simulação à vista do vilarejo, aos painéis, aos alertas e ao log. Nunca altera o estado. */
import { seasonOf } from '../engine/calendar';
import { defaultGameData } from '../engine/data/bundle';
import { isBlocked, type EconomyRow } from '../engine/economy';
import type { SimEvent, SimState } from '../engine/types';
import { eventImportance, formatEvent, formatTime, itemName } from '../text/format';
import type { FromWorker, Speed, ToWorker } from '../worker/protocol';
import { itemIconUrl, portraitUrl } from './art';
import { WorldView } from './map';
import { civLink, economyPanel, esc, lordPanel, personBody, personHeader, peopleList, realmPanel } from './panels';
import { VillageView } from './village';
import { isMobile, onMobileChange } from './screen';
import { here, setViewed, viewedId } from './viewed';

const data = defaultGameData();
const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

const worker = new Worker(new URL('../worker/sim.worker.ts', import.meta.url), { type: 'module' });
const send = (msg: ToWorker) => worker.postMessage(msg);

const village = new VillageView($('#map'), data);
const worldView = new WorldView($('#world'));
let view: 'vila' | 'mundo' = 'vila';
let state: SimState | undefined;
let economy: EconomyRow[] = [];
let speed: Speed = 0;
let lastSpeed: Speed = 1;
let selected: number | undefined;
const events: SimEvent[] = [];
const MAX_LOG = 1500;
let panelsDirty = true;
let headerKey = '';
let currentTab = 'pessoa';
/** Nomes de quem já apareceu (inclusive de outros vilarejos, que não vêm no snapshot). */
const names = new Map<number, string>();
/** Centralizar a câmera no próximo snapshot (vilarejo novo). */
let recenter = true;
/** Eventos do reino que aparecem no diário de todos os vilarejos do reino. */
const REALM_EVENTS = new Set(['lei_muda', 'lei_jogador', 'vilarejo_muda_reino', 'tributo', 'tributo_atrasado']);
/** Notícias do mundo: aparecem no diário de qualquer vilarejo. */
const WORLD_EVENTS = new Set(['aldeia_fundada', 'reino_fundado', 'vilarejo_abandonado', 'capital_muda', 'reino_acaba', 'vilarejo_dominado', 'reino_absorvido']);

// ---------- Worker ----------

worker.onmessage = (e: MessageEvent<FromWorker>) => {
  const msg = e.data;
  if (msg.type === 'world') {
    worldView.setWorld(msg);
    worldFitted = false;
    events.length = 0;
    names.clear();
    groups.clear();
    $('#log').innerHTML = '';
    return;
  }
  if (msg.type === 'territory') {
    worldView.setTerritory(msg.territory);
    return;
  }
  if (msg.type === 'roads') {
    worldView.setRoads(msg.roads);
    return;
  }
  if (msg.type === 'local') {
    if (msg.fresh) {
      // Outro vilarejo: mapa novo, ninguém selecionado, diário só dele, câmera na feira.
      setViewed(msg.settlement);
      village.setLocal(msg.local);
      selected = undefined;
      village.selected = undefined;
      headerKey = '';
      recenter = true;
      rebuildLog();
    } else village.updateLocal(msg.local);
    return;
  }
  const first = !state;
  state = msg.state;
  economy = msg.economy;
  speed = msg.speed;
  for (const c of state.civs) names.set(c.id, c.name);
  for (const [id, n] of Object.entries(msg.names)) names.set(Number(id), n);
  village.onSnapshot(state);
  if (recenter) {
    recenter = false;
    const p = village.storeSpot(state);
    if (p) village.centerOn(p.x, p.y);
    if (worldFitted) {
      const s = here(state);
      worldView.centerOn(s.x + 0.5, s.y + 0.5);
    }
  }
  if (first && isMobile()) {
    // No celular começa mais de longe, para caber mais da vila na tela.
    village.cam.zoom = 1.5;
    setTimeout(() => $('#map-hint').classList.add('gone'), 8000);
  }
  for (const ev of msg.events) appendEvent(ev);
  if (events.length > MAX_LOG) events.splice(0, events.length - MAX_LOG);
  panelsDirty = true;
};

function startWorld(seed: string): void {
  state = undefined;
  recenter = true;
  ($('#seed-input') as HTMLInputElement).value = seed;
  try {
    const url = new URL(location.href);
    url.searchParams.set('seed', seed);
    history.replaceState(null, '', url);
  } catch {
    // Em alguns visualizadores (ex.: página incorporada) a URL não pode ser alterada.
  }
  send({ type: 'init', seed });
}

function setSpeed(s: Speed): void {
  if (s > 0) lastSpeed = s;
  send({ type: 'speed', speed: s });
}

/** A primeira vez que o mapa do mundo abre (em cada mundo), enquadra todos os vilarejos. */
let worldFitted = false;

function setView(v: 'vila' | 'mundo'): void {
  view = v;
  $('#map').style.display = v === 'vila' ? 'block' : 'none';
  $('#world').style.display = v === 'mundo' ? 'block' : 'none';
  const m = isMobile();
  $('#view-toggle').textContent = v === 'vila' ? (m ? 'Mundo' : 'Mapa do mundo (M)') : (m ? 'Vila' : 'Voltar à vila (M)');
  $('#map-hint').textContent = v === 'vila'
    ? (m ? 'Arraste · pinça para zoom · toque numa pessoa ou lugar' : 'Arraste para mover · roda para zoom · clique numa pessoa · C centraliza · M mapa do mundo')
    : (m ? 'Toque num vilarejo para entrar · cores = reinos' : 'Mapa do mundo: cores = reinos, ♛ = capital · clique num vilarejo para entrar · M volta');
  village.resize();
  worldView.resize();
  if (v === 'mundo' && !worldFitted && state) {
    worldFitted = true;
    worldView.fitVillages(state);
  }
}

// ---------- Log (com agrupamento de repetições) ----------

const name = (id: number) => state?.civs.find((c) => c.id === id)?.name ?? names.get(id) ?? '?';

/** O evento é do vilarejo visto (ou do reino dele, para leis e tributo)? */
function isHere(ev: SimEvent): boolean {
  if (ev.s === viewedId() || ev.data.para === viewedId() || WORLD_EVENTS.has(ev.type)) return true;
  if (!state || !REALM_EVENTS.has(ev.type)) return false;
  const realm = (id: number | undefined) => state!.settlements.find((s) => s.id === id)?.realm;
  return realm(ev.s) === realm(viewedId());
}

function eventHtml(ev: SimEvent): string {
  const text = esc(formatEvent(data, ev, name));
  let html = text;
  for (const id of ev.actors) {
    const civ = state?.civs.find((c) => c.id === id);
    if (civ) html = html.replace(esc(civ.name), civLink(civ));
  }
  return `<span class="t">${esc(isMobile() ? shortTime(ev.tick) : formatTime(data, ev.tick))}</span>${html}`;
}

function passesFilter(ev: SimEvent): boolean {
  const level = Number(($('#log-level') as HTMLSelectElement).value);
  if (!isHere(ev)) return false;
  if (eventImportance(data, ev) < level) return false;
  if (($('#log-only-selected') as HTMLInputElement).checked) return selected !== undefined && ev.actors.includes(selected);
  return true;
}

/** Grupos abertos: o mesmo acontecimento com pessoas diferentes, no mesmo dia, vira uma linha só. */
const groups = new Map<string, { li: HTMLLIElement; tick: number; others: number[] }>();
const groupKey = (ev: SimEvent) => (ev.actors.length === 1 ? `${ev.type}|${JSON.stringify(ev.data)}` : '');

function othersHtml(others: number[]): string {
  const links = others.slice(0, 6).map((id) => civLink(state?.civs.find((c) => c.id === id))).join(', ');
  const more = others.length > 6 ? ` e mais ${others.length - 6}` : '';
  return ` <span class="also">+${others.length} ${others.length === 1 ? 'pessoa' : 'pessoas'}: ${links}${more}</span>`;
}

let stickLog = true;
$('#log').addEventListener('scroll', () => {
  const log = $('#log');
  stickLog = log.scrollTop + log.clientHeight >= log.scrollHeight - 30;
});

function appendEvent(ev: SimEvent): void {
  events.push(ev);
  if (!passesFilter(ev)) return;
  const log = $('#log');
  const atBottom = stickLog;
  const key = groupKey(ev);
  const g = key ? groups.get(key) : undefined;
  if (g && ev.tick - g.tick < data.config.tempo.ticksPorDia && g.li.isConnected && !g.others.includes(ev.actors[0]!)) {
    g.others.push(ev.actors[0]!);
    g.li.querySelector('.also')?.remove();
    g.li.insertAdjacentHTML('beforeend', othersHtml(g.others));
  } else {
    const li = document.createElement('li');
    li.className = `imp${eventImportance(data, ev)}`;
    li.innerHTML = eventHtml(ev);
    log.appendChild(li);
    if (key) groups.set(key, { li, tick: ev.tick, others: [] });
    while (log.children.length > 400) log.removeChild(log.firstChild!);
  }
  if (atBottom) log.scrollTop = log.scrollHeight;
}

function rebuildLog(): void {
  $('#log').innerHTML = '';
  groups.clear();
  const keep = events.slice();
  events.length = 0;
  for (const ev of keep.slice(-600)) appendEvent(ev);
  $('#log').scrollTop = $('#log').scrollHeight;
}

// ---------- Alertas ----------

interface Alert {
  level: 'red' | 'yel';
  text: string;
  /** Pessoas envolvidas (clicar vai passando por elas) ou uma aba para abrir. */
  people?: number[];
  tab?: string;
}
const alertCycle = new Map<string, number>();

function computeAlerts(st: SimState): Alert[] {
  const out: Alert[] = [];
  const alive = st.civs.filter((c) => c.alive);
  const s = here(st);
  const flagged = (f: string) => alive.filter((c) => c.flags[f]).map((c) => c.id);
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const hungry = flagged('fome_grave');
  if (hungry.length) out.push({ level: 'red', text: `${plural(hungry.length, 'pessoa passando', 'pessoas passando')} fome`, people: hungry });
  const cold = flagged('frio_grave');
  if (cold.length) out.push({ level: 'red', text: `${plural(cold.length, 'pessoa', 'pessoas')} com frio em casa sem lenha`, people: cold });
  const locked = flagged('trancado');
  if (locked.length) out.push({ level: 'red', text: `${plural(locked.length, 'pessoa trancada', 'pessoas trancadas')} em casa (sem sabão)`, people: locked });
  const inCrisis = alive.filter((c) => c.crisis).map((c) => c.id);
  if (inCrisis.length) out.push({ level: 'red', text: `${plural(inCrisis.length, 'pessoa em crise', 'pessoas em crise')}`, people: inCrisis });
  const edge = alive.filter((c) => !c.crisis && c.mood < data.config.humor.limiarAlerta).map((c) => c.id);
  if (edge.length) out.push({ level: 'yel', text: `${plural(edge.length, 'pessoa infeliz', 'pessoas infelizes')}, perto de uma crise`, people: edge });
  const sick = alive.filter((c) => c.disease && !c.disease.treated).map((c) => c.id);
  if (sick.length >= 3 || (sick.length && (s.stock.remedio ?? 0) <= 0)) {
    const noMed = (s.stock.remedio ?? 0) <= 0;
    out.push({ level: noMed ? 'red' : 'yel', text: `${plural(sick.length, 'doente', 'doentes')} sem tratamento${noMed ? ' — sem remédio na feira' : ''}`, people: sick });
  }
  const thirsty = flagged('abstinencia');
  if (thirsty.length) out.push({ level: 'yel', text: `${plural(thirsty.length, 'pessoa', 'pessoas')} sem cerveja`, people: thirsty });
  const food = Object.keys(s.stock).reduce((a, k) => a + s.stock[k]! * (data.item.get(k)?.nutricao ?? 0), 0);
  const days = food / Math.max(1, alive.length);
  if (days < 3) out.push({ level: days < 1 ? 'red' : 'yel', text: `Comida na feira para ${days.toFixed(1)} dias`, tab: 'economia' });
  const season = seasonOf(st.tick, data.config);
  const fuel = Object.keys(s.stock).reduce((a, k) => a + s.stock[k]! * (data.item.get(k)?.combustivel ?? 0), 0);
  if ((season === 'outono' || season === 'inverno') && fuel < (s.targets['cat:combustivel'] ?? 0) * 0.5) {
    out.push({ level: 'yel', text: 'Pouca lenha para o inverno', tab: 'economia' });
  }
  for (const r of economy.filter(isBlocked).slice(0, 3)) {
    out.push({ level: 'yel', text: `${itemName(data, r.item)}: ${r.status}`, tab: 'economia' });
  }
  const recent = st.civs.filter((c) => !c.alive && c.death && st.tick - c.death.tick < data.config.tempo.ticksPorDia);
  for (const c of recent.slice(0, 2)) out.push({ level: 'red', text: `${c.name} morreu (${c.death!.cause})`, people: [c.id] });
  const left = st.civs.filter((c) => c.departed !== undefined && st.tick - c.departed < data.config.tempo.ticksPorDia);
  for (const c of left.slice(0, 2)) out.push({ level: 'red', text: `${c.name} foi embora do vilarejo`, people: [c.id] });
  return out;
}

let alertsKey = '';
function renderAlerts(): void {
  if (!state) return;
  const alerts = computeAlerts(state);
  const key = alerts.map((a) => a.text).join('|');
  if (key === alertsKey) return;
  alertsKey = key;
  // No celular só os dois primeiros ficam à vista; "+N" mostra o resto.
  const extra = Math.max(0, alerts.length - 2);
  $('#alerts').innerHTML = alerts
    .map((a, i) => `<div class="alert ${a.level}${i >= 2 ? ' extra' : ''}" data-alert="${i}" title="Clique para ver">${esc(a.text)}</div>`)
    .join('') + (extra > 0 ? `<div class="alert-more">${$('#alerts').classList.contains('open') ? 'menos' : `+${extra} ${extra === 1 ? 'alerta' : 'alertas'}`}</div>` : '');
  ($('#alerts') as HTMLElement & { _alerts?: Alert[] })._alerts = alerts;
}

$('#alerts').addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('.alert-more')) {
    $('#alerts').classList.toggle('open');
    alertsKey = '';
    renderAlerts();
    return;
  }
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-alert]');
  const alerts = ($('#alerts') as HTMLElement & { _alerts?: Alert[] })._alerts;
  if (!el || !alerts) return;
  const a = alerts[Number(el.dataset.alert)];
  if (!a) return;
  if (a.people?.length) {
    const k = ((alertCycle.get(a.text) ?? -1) + 1) % a.people.length;
    alertCycle.set(a.text, k);
    focusCiv(a.people[k]!);
  } else if (a.tab) showTab(a.tab);
});

// ---------- Painéis ----------

function select(id: number | undefined): void {
  selected = id;
  village.selected = id;
  headerKey = '';
  panelsDirty = true;
  if (id !== undefined) showTab('pessoa');
  if (($('#log-only-selected') as HTMLInputElement).checked) rebuildLog();
}

function focusCiv(id: number): void {
  select(id);
  const civ = state?.civs.find((c) => c.id === id);
  if (village.cam.zoom < 2) village.cam.zoom = 2;
  if (civ) village.centerOn(civ.x, civ.y + sheetOffset());
  if (view !== 'vila') setView('vila');
}

function showTab(tab: string): void {
  currentTab = tab;
  if (isMobile()) setSheet(tab);
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', (b as HTMLElement).dataset.tab === tab));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.id === `tab-${tab}`));
  panelsDirty = true;
}

function res(item: string, value: string, title: string, warn = false): string {
  return `<span class="res ${warn ? 'warn' : ''}" title="${esc(title)}"><img src="${itemIconUrl(item)}" alt="" /><b>${value}</b></span>`;
}

/** "Prim. 3 · 14h · ano 1" (cabe na barra do celular). */
function shortTime(tick: number): string {
  const t = data.config.tempo;
  const day = Math.floor(tick / t.ticksPorDia);
  const season = data.textos.estacoes[seasonOf(tick, data.config)];
  const hour = Math.floor(((tick % t.ticksPorDia) / t.ticksPorDia) * 24);
  const year = Math.floor(day / (t.diasPorEstacao * 4)) + 1;
  return `${season.slice(0, 4)}. ${(day % t.diasPorEstacao) + 1} · ${String(hour).padStart(2, '0')}h · ano ${year}`;
}

function renderTopbar(): void {
  if (!state) return;
  const s = here(state);
  $('#village-name').textContent = s.name;
  $('#place-tag').textContent = s.name;
  $('#clock').textContent = isMobile() ? shortTime(state.tick) : formatTime(data, state.tick);
  document.querySelectorAll<HTMLButtonElement>('.speed button').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.speed) === speed);
  });
  const living = state.civs.filter((c) => c.alive);
  const alive = living.length;
  const moodAvg = living.reduce((a, c) => a + c.mood, 0) / Math.max(1, alive);
  const food = Object.keys(s.stock).reduce((a, k) => a + s.stock[k]! * (data.item.get(k)?.nutricao ?? 0), 0);
  const fuel = Object.keys(s.stock).reduce((a, k) => a + s.stock[k]! * (data.item.get(k)?.combustivel ?? 0), 0);
  const foodDays = food / Math.max(1, alive);
  const short = economy.filter(isBlocked).length;
  const stock = (k: string) => s.stock[k] ?? 0;
  const fams = state.families.filter((f) => !f.gone && !f.lord && f.members.length > 0);
  const poorFams = fams.filter((f) => f.money < 20).length;
  const lordMoney = state.families.find((f) => f.lord)?.money ?? 0;
  $('#summary').innerHTML = `
    <span class="res" title="Pessoas vivas">👤<b>${alive}</b></span>
    <span class="res ${moodAvg < data.config.humor.limiarAlerta ? 'warn' : ''}" title="Humor médio do vilarejo (0 a 100)">☺<b>${Math.round(moodAvg)}</b></span>
    ${res('pao', `${foodDays.toFixed(1)} dias`, 'Comida à venda na feira (dias para todos)', foodDays < 2)}
    ${res('tora', `${Math.round(fuel)}`, 'Lenha e carvão à venda na feira (valor de queima)')}
    ${res('sabao', `${stock('sabao')}`, 'Sabão à venda na feira', stock('sabao') <= 0)}
    ${res('cerveja', `${stock('cerveja')}`, 'Cerveja à venda na feira', stock('cerveja') <= 0)}
    ${res('remedio', `${stock('remedio')}`, 'Remédio à venda na feira', stock('remedio') <= 0)}
    <span class="res ${poorFams > living.length / 8 ? 'warn' : ''}" title="Moedas: família do meio (por pessoa) · famílias quase sem dinheiro · cofre do senhor">🪙<b>${s.medianWealth}</b>/pessoa · ${poorFams} pobres · senhor ${lordMoney}</span>
    <span class="res ${short > 0 ? 'warn' : ''}" title="Itens em falta que ninguém consegue produzir (falta insumo ou ninguém tem o ofício)">⛓<b>${short}</b> travadas</span>`;
}

function renderPanels(): void {
  if (!state) return;
  if (currentTab === 'pessoa') {
    const el = $('#tab-pessoa');
    const civ = selected !== undefined ? state.civs.find((c) => c.id === selected) : undefined;
    if (!civ) {
      el.innerHTML = '<p class="empty">Clique numa pessoa no mapa, num nome no diário ou na aba Gente.</p>';
      headerKey = '';
      return;
    }
    const key = `${civ.id}:${civ.profession}:${civ.alive}`;
    const sel = document.getElementById('prof-select');
    if (key !== headerKey && document.activeElement !== sel) {
      el.innerHTML = `<div id="person-head">${personHeader(data, civ, portraitUrl(village.portraitLook(civ)))}</div><div id="person-body"></div>`;
      headerKey = key;
    }
    const body = document.getElementById('person-body');
    if (body) body.innerHTML = personBody(data, state, civ);
  } else if (currentTab === 'economia') {
    $('#tab-economia').innerHTML = economyPanel(data, state, here(state), economy);
  } else if (currentTab === 'senhor') {
    // Não redesenha enquanto o jogador mexe num imposto.
    if (!(document.activeElement as HTMLElement | null)?.classList.contains('policy-select')) $('#tab-senhor').innerHTML = lordPanel(data, state, here(state), village.lotCount);
  } else if (currentTab === 'reino') {
    if (!(document.activeElement as HTMLElement | null)?.classList.contains('law-select')) $('#tab-reino').innerHTML = realmPanel(data, state, here(state), names);
  } else if (currentTab === 'gente') {
    const el = $('#tab-gente');
    if (!el.querySelector('input')) {
      el.innerHTML = '<input id="people-filter" placeholder="Filtrar por nome, ofício ou traço…" /><div id="people-list"></div>';
      el.querySelector('input')!.addEventListener('input', () => (panelsDirty = true));
    }
    const filter = (el.querySelector('input') as HTMLInputElement).value;
    $('#people-list').innerHTML = peopleList(data, state, filter);
  }
}

// ---------- Entrada ----------

document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const link = t.closest<HTMLElement>('[data-civ]');
  if (link) focusCiv(Number(link.dataset.civ));
  const tab = t.closest<HTMLElement>('.tabs button');
  if (tab?.dataset.tab) showTab(tab.dataset.tab);
  const sp = t.closest<HTMLElement>('.speed button');
  if (sp) setSpeed(Number(sp.dataset.speed) as Speed);
  if (t.closest('#view-toggle')) setView(view === 'vila' ? 'mundo' : 'vila');
  if (t.closest('#village-name') || t.closest('#place-tag')) setView('mundo');
  const go = t.closest<HTMLElement>('[data-village]');
  if (go) {
    e.preventDefault();
    enterVillage(Number(go.dataset.village));
  }
  const tabLink = t.closest<HTMLElement>('[data-tab-link]');
  if (tabLink?.dataset.tabLink) {
    e.preventDefault();
    showTab(tabLink.dataset.tabLink);
  }
  if (t.closest('#center-btn')) centerVillage();
  if (t.closest('#menu-btn')) document.body.classList.toggle('menu-open');
  const nav = t.closest<HTMLElement>('#mobile-nav button');
  if (nav?.dataset.sheet) {
    if (sheet === nav.dataset.sheet) setSheet(null);
    else if (nav.dataset.sheet === 'diario') setSheet('diario');
    else showTab(nav.dataset.sheet);
  }
  if (t.closest('.sheet-close')) setSheet(null);
});

document.addEventListener('change', (e) => {
  const t = e.target as HTMLElement;
  if (t.id === 'prof-select' && selected !== undefined) {
    send({ type: 'command', cmd: { type: 'setProfession', civ: selected, profession: (t as HTMLSelectElement).value } });
    (t as HTMLSelectElement).blur();
    headerKey = '';
  }
  if (t.classList.contains('policy-select') && state) {
    const v = (t as HTMLSelectElement).value;
    const key = t.dataset.key as 'feira' | 'talha' | 'dizimo';
    send({ type: 'command', cmd: { type: 'setPolicy', settlement: viewedId(), key, level: v === 'auto' ? null : Number(v) } });
    (t as HTMLSelectElement).blur();
    panelsDirty = true;
  }
  if (t.classList.contains('law-select') && state) {
    const v = (t as HTMLSelectElement).value;
    const key = t.dataset.key as 'tributo' | 'teto' | 'justica';
    send({ type: 'command', cmd: { type: 'setLaw', realm: here(state).realm, key, level: v === 'auto' ? null : Number(v) } });
    (t as HTMLSelectElement).blur();
    panelsDirty = true;
  }
  if (t.id === 'log-level' || t.id === 'log-only-selected') rebuildLog();
});

$('#seed-form').addEventListener('submit', (e) => {
  e.preventDefault();
  document.body.classList.remove('menu-open');
  const v = ($('#seed-input') as HTMLInputElement).value.trim();
  startWorld(v || randomSeed());
});

document.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'SELECT') return;
  if (e.code === 'Space') {
    e.preventDefault();
    setSpeed(speed === 0 ? lastSpeed : 0);
  } else if (e.key === '1') setSpeed(1);
  else if (e.key === '2') setSpeed(3);
  else if (e.key === '3') setSpeed(6);
  else if (e.key.toLowerCase() === 'm') setView(view === 'vila' ? 'mundo' : 'vila');
  else if (e.key.toLowerCase() === 'c') centerVillage();
else if (e.key === 'Escape') select(undefined);
});

// Mapa: arrastar, zoom (roda ou pinça) e toque/clique, com mouse ou dedo (Pointer Events).
interface Drag { x: number; y: number; camX: number; camY: number; moved: boolean }
let drag: Drag | undefined;
const pointers = new Map<number, { x: number; y: number }>();
/** Pinça: distância de referência entre os dois dedos (a vila dá zoom em degraus a cada 30% de mudança). */
let pinch: { d: number; mx: number; my: number } | undefined;
let infoTimer: ReturnType<typeof setTimeout> | undefined;

const activeCam = () => (view === 'vila' ? village.cam : worldView.cam);
const pinchInfo = () => {
  const [a, b] = [...pointers.values()];
  return { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), mx: (a!.x + b!.x) / 2, my: (a!.y + b!.y) / 2 };
};

/** Mostra o nome do lugar por alguns segundos (no toque não existe "passar o mouse"). */
function flashInfo(text: string): void {
  $('#tile-info').textContent = text;
  if (infoTimer) clearTimeout(infoTimer);
  infoTimer = setTimeout(() => ($('#tile-info').textContent = ''), 3000);
}

for (const cv of [village.canvas, worldView.canvas]) {
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      const cam = activeCam();
      drag = { x: e.clientX, y: e.clientY, camX: cam.x, camY: cam.y, moved: false };
    } else if (pointers.size === 2) {
      pinch = pinchInfo();
      if (drag) drag.moved = true;
    }
  });
  cv.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !drag) {
      if (view === 'vila') {
        $('#tile-info').textContent = state ? village.tileName(state, e.clientX, e.clientY) : '';
        village.hovered = state ? village.pickCiv(state, e.clientX, e.clientY) : undefined;
      } else {
        $('#tile-info').textContent = worldView.tileName(e.clientX, e.clientY, state);
        worldView.canvas.style.cursor = state && worldView.pickVillage(state, e.clientX, e.clientY) ? 'pointer' : '';
      }
    }
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size >= 2 && pinch) {
      const now = pinchInfo();
      // Arrasta junto com o meio dos dedos.
      const cam = activeCam();
      const k = view === 'vila' ? village.tilesPerCssPixel : 1 / worldView.cam.zoom;
      cam.x -= (now.mx - pinch.mx) * k;
      cam.y -= (now.my - pinch.my) * k;
      if (view === 'vila') {
        const r = now.d / pinch.d;
        if (r > 1.3 || r < 0.77) {
          village.zoomAt(now.mx, now.my, r > 1 ? 1 : -1);
          pinch = now;
        } else pinch = { ...pinch, mx: now.mx, my: now.my };
      } else {
        worldView.zoomAt(now.mx, now.my, now.d / pinch.d);
        pinch = now;
      }
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > (e.pointerType === 'mouse' ? 4 : 10)) {
      drag.moved = true;
      document.body.classList.add('dragging');
    }
    if (!drag.moved) return;
    if (view === 'vila') {
      village.cam.x = drag.camX - dx * village.tilesPerCssPixel;
      village.cam.y = drag.camY - dy * village.tilesPerCssPixel;
    } else {
      worldView.cam.x = drag.camX - dx / worldView.cam.zoom;
      worldView.cam.y = drag.camY - dy / worldView.cam.zoom;
    }
  });
  const end = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = undefined;
    if (pointers.size > 0) {
      // Sobrou um dedo depois da pinça: recomeça o arrasto dali, sem contar como toque.
      const [p] = [...pointers.values()];
      const cam = activeCam();
      drag = { x: p!.x, y: p!.y, camX: cam.x, camY: cam.y, moved: true };
      return;
    }
    const tap = drag && !drag.moved && e.type === 'pointerup';
    drag = undefined;
    document.body.classList.remove('dragging');
    if (!tap || !state) return;
    const touch = e.pointerType !== 'mouse';
    if (view === 'vila') {
      const id = village.pickCiv(state, e.clientX, e.clientY, touch ? 1.2 : 0.7);
      if (id !== undefined || !touch) select(id);
      // No toque, o lugar aparece ao tocar fora de uma pessoa.
      if (touch && id === undefined) flashInfo(village.tileName(state, e.clientX, e.clientY));
    } else {
      const v = worldView.pickVillage(state, e.clientX, e.clientY, touch);
      if (v) enterVillage(v.id);
      else if (touch) flashInfo(worldView.tileName(e.clientX, e.clientY, state));
    }
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !drag) $('#tile-info').textContent = '';
  });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (cv === village.canvas) village.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1 : -1);
    else worldView.zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.15 : 1 / 1.15);
  }, { passive: false });
}

/** Entra num vilarejo (o worker passa a mandar só ele) e volta à vista de perto. */
function enterVillage(id: number): void {
  if (id !== viewedId()) send({ type: 'view', settlement: id });
  setView('vila');
}

function centerVillage(): void {
  if (!state) return;
  const p = village.storeSpot(state);
  if (p) village.centerOn(p.x, p.y);
  setView('vila');
}

// ---------- Celular: gavetas dos painéis ----------

/** Gaveta aberta no celular: 'diario', uma aba do painel, ou nenhuma. */
let sheet: string | null = null;

function setSheet(s: string | null): void {
  sheet = s;
  document.body.classList.toggle('sheet-diario', s === 'diario');
  document.body.classList.toggle('sheet-panel', s !== null && s !== 'diario');
  document.querySelectorAll<HTMLElement>('#mobile-nav button').forEach((b) => b.classList.toggle('active', b.dataset.sheet === s));
  if (s === 'diario') {
    const log = $('#log');
    log.scrollTop = log.scrollHeight;
  }
}

/** Quanto descer o centro da câmera (em tiles) para quem está em foco não ficar embaixo da gaveta. */
function sheetOffset(): number {
  if (!isMobile() || sheet === null) return 0;
  const h = ($('#side') as HTMLElement).getBoundingClientRect().height;
  return (h / 2) * village.tilesPerCssPixel;
}

function applyMobile(): void {
  const m = isMobile();
  document.body.classList.toggle('mobile', m);
  if (!m) {
    setSheet(null);
    document.body.classList.remove('menu-open');
  }
  const nav = document.getElementById('mobile-nav');
  if (nav) document.body.style.setProperty('--nav-h', `${nav.getBoundingClientRect().height || 56}px`);
  setView(view);
  panelsDirty = true;
}
onMobileChange(applyMobile);

// ---------- Laço de desenho ----------

window.addEventListener('resize', () => {
  village.resize();
  worldView.resize();
});
applyMobile();

let lastPanel = 0;
function frame(now: number): void {
  if (view === 'vila') village.draw(state);
  else worldView.draw(state);
  if (panelsDirty && now - lastPanel > 250) {
    renderTopbar();
    renderAlerts();
    renderPanels();
    panelsDirty = false;
    lastPanel = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function randomSeed(): string {
  return String(Math.floor(Math.random() * 1e6));
}

function initialSeed(): string {
  try {
    return new URL(location.href).searchParams.get('seed') ?? randomSeed();
  } catch {
    return randomSeed();
  }
}

startWorld(initialSeed());
