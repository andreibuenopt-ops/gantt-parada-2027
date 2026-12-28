// Página do Gantt da parada: estado, gravação, lista, linha do tempo e edição.
{
const $ = i => document.getElementById(i), M = Motor;
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const copia = x => JSON.parse(JSON.stringify(x));
const DISC = { P: 'Produção', M: 'Mecânica', E: 'Elétrica' }, SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const dois = n => String(n).padStart(2, '0');
const data = t => { const d = new Date(M.EPOCA + t * 60000); return dois(d.getUTCDate()) + '/' + dois(d.getUTCMonth() + 1); };
const hora = t => { const d = new Date(M.EPOCA + t * 60000); return dois(d.getUTCHours()) + ':' + dois(d.getUTCMinutes()); };
const dh = t => data(t) + ' ' + hora(t);
const dur = m => m < 60 ? m + 'min' : Math.floor(m / 60) + 'h' + (m % 60 ? dois(m % 60) : '');
const lerDur = s => {
  s = String(s).trim().toLowerCase().replace(',', '.'); let m;
  if ((m = /^(\d+)\s*(?:h|:)\s*(\d{1,2})\s*(?:m|min)?$/.exec(s))) return m[1] * 60 + +m[2];
  if ((m = /^(\d+(?:\.\d+)?)\s*h$/.exec(s))) return Math.round(m[1] * 60);
  if ((m = /^(\d+)\s*(?:m|min)?$/.exec(s))) return +m[1];
  return null;
};
const nf = n => Math.round(n).toLocaleString('pt-BR');
const semAcento = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const pl = (n, um, mais) => nf(n) + ' ' + (n === 1 ? um : mais);

// ---------- dados ----------
let B = { area: [], lib: [], equipe: [], modelo: [], fora: [], cal: null }, baseT = new Map(), baseE = new Map(), ordemBase = new Map();
const mud = new Map();                 // caminho -> documento salvo (o que difere da versão 1)
let T = new Map(), E = new Map(), LIB = [], CAL = null, R = null, sucess = new Map();
const ui = { aba: 'gantt', abertos: { marcos: 0, patio: 1, 'patio.M': 1 }, busca: '', f: {}, zoom: 0, sel: null, foco: null, marca: null, nova: null, filtros: false, eqAberta: null, topo: {} };
const grade = a => a === 'gantt' || a === 'seq'; // as duas abas que mostram a linha do tempo

function remontar() {
  T = new Map(baseT); E = new Map([...baseE].map(([k, v]) => [k, v]));
  LIB = B.lib; CAL = B.cal;
  for (const [p, d] of mud) {
    const [col, id] = p.split('/');
    if (col === 'tarefas') { if (d.x) T.delete(id); else T.set(id, d); }
    else if (col === 'equipes') { if (d.x) E.delete(d.id); else E.set(d.id, { ...E.get(d.id), ...d }); }
    else if (p === 'config/cal') CAL = { ...B.cal, ...d };
    else if (p === 'config/libs') LIB = B.lib.map(l => ({ ...l, ...(d[l.id] || {}) }));
  }
  R = M.calcular({ tarefas: T, libs: LIB, equipes: E, nBase: new Map([...baseE].map(([k, v]) => [k, v.n])), cal: CAL });
  sucess = new Map(); for (const t of T.values()) for (const p of t.pred || []) sucess.set(p, [...(sucess.get(p) || []), t.id]);
}
const eqPath = id => { const b = baseE.get(id); if (b) return 'equipes/' + b.doc; for (const [p, d] of mud) if (d.id === id && p.startsWith('equipes/')) return p; return null; };
const nomePessoa = (p, i) => E.get(p)?.nomes?.[i] || p + ' ' + dois(i + 1);

// ---------- alterações, desfazer ----------
const canon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(c => [c, v[c]])) : v);
const feito = [], refeito = []; let pronto = false, edita = !window.BANCO; // com banco online, só o editor altera
function gravar(lista, msg) {          // lista: [caminho, documento ou null para voltar à versão 1]
  if (!edita) { avisar('Só consulta. Para mudar o Gantt, entre com o login de editor.'); return false; }
  if (!pronto) { avisar('Ainda carregando o que foi salvo. Tente de novo em instantes.'); return false; }
  const passo = [];
  for (let [p, d] of lista) {
    if (d) d = copia(d);
    const [col, id] = p.split('/'); if (d && col === 'tarefas' && baseT.has(id) && canon(d) === canon(baseT.get(id))) d = null;
    const antes = mud.get(p) || null; if (canon(antes) === canon(d)) continue;
    passo.push([p, antes, d]); if (d) mud.set(p, d); else mud.delete(p);
  }
  if (!passo.length) return false;
  feito.push(passo); if (feito.length > 200) feito.shift(); refeito.length = 0;
  passo.forEach(x => enviar(x[0])); depois(); if (msg) avisar(msg, true); return true;
}
function andar(de, para, k) {
  if (!edita) return;
  const passo = de.pop(); if (!passo) return;
  for (const x of passo) { const d = x[k]; if (d) mud.set(x[0], d); else mud.delete(x[0]); enviar(x[0]); }
  para.push(passo); depois(); painel(); esconderAviso();
}
function depois() { remontar(); if (ui.sel && !T.has(ui.sel)) { ui.sel = null; painel(); } desenhar(); atualizarPainel(); }
const salvarT = (t, msg) => gravar([['tarefas/' + t.id, t]], msg);
function mudarT(id, fn, msg) { const t = copia(T.get(id)); fn(t); return salvarT(t, msg); }

function retirar(ids) {
  const fora = new Set(ids), nov = new Map();
  for (const id of ids) for (const s of sucess.get(id) || []) if (!fora.has(s)) nov.set(s, null);
  // quem dependia da retirada passa a esperar o que ela esperava
  const herda = (id, visto) => (T.get(id)?.pred || []).flatMap(p => visto.has(p) ? [] : fora.has(p) ? herda(p, new Set([...visto, p])) : [p]);
  const lista = ids.map(id => ['tarefas/' + id, baseT.has(id) ? { x: 1 } : null]);
  for (const s of nov.keys()) { const t = copia(T.get(s)); t.pred = [...new Set(t.pred.flatMap(p => fora.has(p) ? herda(p, new Set([p])) : [p]))].filter(p => p !== s); lista.push(['tarefas/' + s, t]); }
  const um = ids.length === 1;
  gravar(lista, (um ? 'Tarefa retirada.' : pl(ids.length, 'tarefa retirada.', 'tarefas retiradas.')) + (nov.size ? ' ' + pl(nov.size, 'tarefa que dependia foi religada.', 'tarefas que dependiam foram religadas.') : ''));
}

// ---------- gravação ----------
let db = null, local = false, erroSalvar = false; const pend = new Set(), indo = new Set(); let tempo = 0;
function status(t, erro) { const s = $('status'); s.className = erro ? 'erro' : ''; s.textContent = t; if (erro && erroSalvar) { const b = document.createElement('button'); b.textContent = 'Tentar de novo'; b.dataset.a = 'resalvar'; s.append(' ', b); } }
function enviar(p) { pend.add(p); status('Salvando'); clearTimeout(tempo); tempo = setTimeout(escoar, 400); }
async function escoar() {
  if (local) {
    try { localStorage.setItem('gantt-parada-2027', JSON.stringify([...mud])); pend.clear(); status('Salvo só neste aparelho'); } catch { status('Não foi possível salvar', true); }
    return;
  }
  for (const p of [...pend]) { if (indo.size >= 4) return; if (indo.has(p)) continue; pend.delete(p); indo.add(p); um(p); }
}
async function um(p) {
  let ok = false;
  for (let i = 0; i < 5 && !ok; i++) {
    try { const d = mud.get(p); if (d) await db.doc(p).set(copia(d)); else await db.doc(p).delete(); ok = true; }
    catch (e) { if (e?.code === 'sem-login') { saiu(); break; } if (!['unavailable', 'resource_exhausted'].includes(e?.code)) break; await new Promise(r => setTimeout(r, 700 * 2 ** i + Math.random() * 400)); }
  }
  indo.delete(p); if (!ok) { pend.add(p); erroSalvar = true; }
  if (erroSalvar) { if (!indo.size) status('Há alteração sem salvar', true); return; }
  if (pend.size) escoar(); else parado();
}
function receber(col, snap) {
  let mudou = false; const vistos = new Set();
  for (const d of snap.docs) {
    const p = col + '/' + d.id; vistos.add(p); if (pend.has(p) || indo.has(p)) continue;
    if (canon(mud.get(p)) !== canon(d.data())) { mud.set(p, copia(d.data())); mudou = true; }
  }
  if (!snap.metadata.fromCache) for (const p of [...mud.keys()]) if (p.startsWith(col + '/') && !vistos.has(p) && !pend.has(p) && !indo.has(p)) { mud.delete(p); mudou = true; }
  return mudou;
}
async function ligarBanco() {
  status('Carregando o que foi salvo');
  const cols = ['tarefas', 'equipes', 'config'], ok = new Set();
  const lento = setTimeout(() => { if (!pronto) status('Sem resposta do salvamento ainda. Dá para consultar.', true); }, 10000);
  if (window.BANCO) { db = window.BANCO; ouvirBanco(cols, ok, lento); await db.iniciar(conexao); clearTimeout(lento); return acesso(); }
  try { db = window.claude?.use ? await window.claude.use('db') : null; } catch { db = null; }
  if (!db) {
    clearTimeout(lento); local = true; try { for (const [p, d] of JSON.parse(localStorage.getItem('gantt-parada-2027') || '[]')) mud.set(p, d); } catch {}
    pronto = true; status('Alterações ficam só neste aparelho'); depois(); painel(); return;
  }
  ouvirBanco(cols, ok, lento);
}
function ouvirBanco(cols, ok, lento) {
  for (const c of cols) db.collection(c).onSnapshot(s => {
    const m = receber(c, s);
    if (!s.metadata.fromCache) { ok.add(c); if (!pronto && ok.size === cols.length) { pronto = true; clearTimeout(lento); parado(); } }
    if (m) { depois(); if (!$('det').contains(document.activeElement)) painel(); }
  }, () => { clearTimeout(lento); pronto = false; status('O salvamento parou. Recarregue a página para continuar editando.', true); });
}

// ---------- login de editor (só com banco online) ----------
const LOCAL = 'gantt-parada-2027', daqui = () => { try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch { return []; } };
const parado = () => { if (!pend.size && !indo.size) status(edita ? 'Tudo salvo' : 'Só consulta'); };
function conexao(ok) { if (ok) { parado(); if (!edita) acesso(); } else status(pronto ? 'Sem conexão. Tentando de novo.' : 'Sem conexão com o banco. Mostrando a versão base.', true); }
function modo(e) {
  edita = e; document.body.classList.toggle('consulta', !e); $('entrar').textContent = e ? 'Sair' : 'Entrar'; $('senha').hidden = !e; const n = e ? daqui().length : 0; $('subir').hidden = !n; $('subir').textContent = 'Enviar ' + pl(n, 'alteração deste aparelho', 'alterações deste aparelho');
  if (!e) { ui.marca = ui.nova = null; feito.length = refeito.length = 0; } botoes(); painel(); travar(); alt = -1; rolar();
  window.SEMANA?.modo(e, saiu); if (!e && ui.aba === 'semana') aba('gantt');
}
async function acesso() { try { modo(await db.editor()); if (pronto) parado(); } catch { modo(false); } }
function saiu() { modo(false); status('O login venceu. Entre de novo para salvar.', true); }
const LIVRES = /^(f-|busca|zoom)/;
function travar() { if (window.BANCO) for (const c of ['det', 've', 'vp']) for (const e of $(c).querySelectorAll('input,select,textarea')) if (!LIVRES.test(e.id)) e.disabled = !edita; }
if (window.BANCO) {
  document.body.classList.add('consulta'); $('entrar').hidden = false; for (const c of ['det', 've', 'vp']) new MutationObserver(travar).observe($(c), { childList: true });
  $('login').addEventListener('close', () => { $('l-senha').value = ''; $('l-erro').hidden = true; });
  $('f-login').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = $('l-ok'), er = $('l-erro'); b.disabled = true; er.hidden = true;
    try { await db.entrar($('l-codigo').value.trim(), $('l-senha').value); $('login').close(); modo(true); erroSalvar = false; if (pend.size) escoar(); else parado(); avisar('Agora o que você mudar no Gantt aparece para todo mundo.'); }
    catch (e) { er.textContent = e.code === 'unavailable' ? 'Sem conexão com o banco. Tente de novo.' : e.code === 'nao-editor' ? 'Esse login existe, mas não tem permissão para editar.' : 'Código ou senha não conferem.'; er.hidden = false; }
    b.disabled = false;
  });
  $('troca').addEventListener('close', () => { $('t-nova').value = $('t-rep').value = ''; $('t-erro').hidden = true; });
  $('f-troca').addEventListener('submit', async ev => {
    ev.preventDefault(); const b = $('t-ok'), er = $('t-erro'), falha = m => { er.textContent = m; er.hidden = false; }; er.hidden = true;
    if ($('t-nova').value !== $('t-rep').value) return falha('As duas senhas estão diferentes.'); b.disabled = true;
    try { await db.trocarSenha($('t-nova').value); $('troca').close(); avisar('Senha trocada.'); }
    catch (e) { if (e.code === 'sem-login') { $('troca').close(); saiu(); } else falha(e.code === 'unavailable' ? 'Sem conexão com o banco. Tente de novo.' : /different|same/i.test(e.message) ? 'A senha nova precisa ser diferente da atual.' : 'O banco não aceitou essa senha. Tente uma mais longa, com letras e números.'); }
    b.disabled = false;
  });
}

// ---------- lista de linhas ----------
let V = [], indice = new Map(), edt = new Map();
const passaFiltro = t => {
  const f = ui.f, r = R.res.get(t.id);
  if (f.area && t.area !== f.area) return false; if (f.disc && t.disc !== f.disc) return false; if (f.resp && t.resp !== f.resp) return false;
  if (f.equipe && !(t.equipe || []).some(e => e.p === f.equipe)) return false;
  if (f.sit === 'atrasa' && !r.atrasa) return false; if (f.sit === 'alta' && t.prior !== 'Alta') return false; if (f.sit === 'est' && !t.est) return false;
  if (f.sit === 'mud' && !mud.has('tarefas/' + t.id)) return false; if (f.sit === 'aviso' && !avisosDe(t).length) return false;
  if (f.dia) { const a = M.deIso(f.dia + 'T00:00'); if (r.f <= a || r.s >= a + 1440) return false; }
  if (ui.busca) { const q = semAcento(ui.busca).split(/\s+/); const x = semAcento([t.nome, t.num, t.id, t.resp, edt.get(t.id), ...(t.equipe || []).map(e => e.p), t.obs].join(' ')); if (!q.every(w => x.includes(w))) return false; }
  return true;
};
const filtrando = () => ui.busca || Object.values(ui.f).some(Boolean);
function avisosDe(t) {
  const r = R.res.get(t.id), a = [];
  if (r.atrasa) a.push('Termina ' + dh(r.f) + ', depois do prazo da área (' + dh(r.prazo) + ').');
  for (const [p, n] of r.falta) a.push('A equipe ' + p + ' tem ' + pl(E.get(p)?.n || 0, 'pessoa', 'pessoas') + ': faltam ' + n + ' para esta tarefa.');
  if (R.ciclo.has(t.id)) a.push('As predecessoras formam um laço. Retire uma delas.');
  if (R.conflito.has(t.id)) a.push('A mesma pessoa está em duas tarefas ao mesmo tempo.');
  if (!(t.equipe || []).some(e => e.n > 0)) a.push('Sem equipe definida.');
  return a;
}
function grupos() {
  const g = new Map(); for (const a of B.area) g.set(a.id, { P: [], M: [], E: [] });
  for (const t of T.values()) (g.get(t.area) || g.get('definir'))[t.disc].push(t);
  edt = new Map(); let ai = 1;
  for (const [, ds] of g) { ai++; let di = 0; for (const d of ['P', 'M', 'E']) if (ds[d].length) { di++; ds[d].sort((x, y) => (ordemBase.get(x.id) ?? x.o ?? 1e15) - (ordemBase.get(y.id) ?? y.o ?? 1e15)); ds[d].forEach((t, i) => edt.set(t.id, ai + '.' + di + '.' + (i + 1))); } }
  return g;
}
// Aba Sequência: uma lista só, das áreas na ordem do processo (pátio até acabamento) e, em cada área, pela hora de início.
const nAbertos = () => Object.entries(ui.abertos).filter(([k, v]) => v && !k.startsWith('q:')).length;
function linhasSequencia(g) {
  let n = 0, vistas = 0;
  for (const a of B.area) {
    const ds = g.get(a.id), todas = [...ds.P, ...ds.M, ...ds.E].map(t => ({ t, r: R.res.get(t.id) })).sort((x, y) => x.r.s - y.r.s || x.r.f - y.r.f);
    todas.forEach(o => { o.n = ++n; }); const l = filtrando() ? todas.filter(o => passaFiltro(o.t)) : todas; if (!l.length) continue; vistas += l.length;
    const id = 'q:' + a.id, ab = ui.abertos[id] !== 0; V.push({ k: 'area', id, nome: a.nome, edt: '', s: Math.min(...l.map(o => o.r.s)), f: Math.max(...l.map(o => o.r.f)), ab, n: l.length });
    if (ab) for (const { t, r, n } of l) linhasTarefa(t, r, n + '');
  }
  return vistas;
}
function linhasTarefa(t, r, num) {
  const ab = ui.abertos['t:' + t.id]; indice.set(t.id, V.length); V.push({ k: 'task', id: t.id, t, r, edt: num, s: r.s, f: r.f, ab }); if (!ab) return;
  let de = 0; t.subs.forEach((x, j) => { const [s, f] = M.datasSub(r, R.tz, de, x[1]); de += x[1]; V.push({ k: 's', id: t.id + '#' + j, t, r, j, nome: x[0], edt: num + '.' + (j + 1), s, f, m: x[1] }); });
}
const G = [];
function montarLinhas() {
  const g = grupos(), fil = filtrando(); V = []; indice = new Map(); G.length = 0; let ai = 1, n = 0;
  if (ui.aba === 'seq') return linhasSequencia(g);
  const ext = l => l.reduce((a, t) => { const r = R.res.get(t.id); return [Math.min(a[0], r.s), Math.max(a[1], r.f)]; }, [Infinity, -Infinity]);
  if (!fil) {
    const ms = [{ k: 'm', id: 'inicio', nome: 'Início da parada', s: M.deIso(CAL.inicio) }, ...LIB.map(l => ({ k: 'm', id: 'lib-' + l.id, nome: 'Liberação ' + l.nome, s: R.liberacao(l.id) })), { k: 'm', id: 'fim', nome: 'Fim da parada', s: M.deIso(CAL.fim) }];
    V.push({ k: 'area', id: 'marcos', nome: 'Marcos da parada', edt: '1', s: ms[0].s, f: ms.at(-1).s, ab: ui.abertos.marcos });
    if (ui.abertos.marcos) ms.forEach((m, i) => V.push({ ...m, f: m.s, edt: '1.' + (i + 1) }));
  }
  for (const a of B.area) {
    ai++; const ds = g.get(a.id), li = { P: ds.P, M: ds.M, E: ds.E }; if (fil) for (const d in li) li[d] = li[d].filter(passaFiltro);
    const tot = [...li.P, ...li.M, ...li.E]; if (!tot.length) continue; n += tot.length;
    const [s, f] = ext(tot), ab = fil ? ui.abertos[a.id] !== 0 : ui.abertos[a.id]; V.push({ k: 'area', id: a.id, nome: a.nome, edt: ai + '', s, f, ab, n: tot.length });
    if (!ab) continue; let di = 0;
    for (const d of ['P', 'M', 'E']) {
      if (ds[d].length) di++; if (!li[d].length) continue; const id = a.id + '.' + d, [s, f] = ext(li[d]), ab = fil ? ui.abertos[id] !== 0 : ui.abertos[id];
      V.push({ k: 'disc', id, nome: DISC[d], edt: ai + '.' + di, s, f, ab, n: li[d].length }); if (!ab) continue;
      for (const t of li[d]) linhasTarefa(t, R.res.get(t.id), edt.get(t.id));
    }
  }
  return n;
}

// ---------- desenho do Gantt ----------
let X0 = 0, X1 = 1, PX = 0, H = 36, alt = 0; const estreito = () => innerWidth <= 640;
const x = t => (t - X0) * PX;
function desenhar() {
  const n = montarLinhas(); let a = Infinity, b = -Infinity; for (const r of R.res.values()) { a = Math.min(a, r.s); b = Math.max(b, r.f); }
  a = Math.min(a, M.deIso(CAL.inicio)); b = Math.max(b, M.deIso(CAL.fim)); X0 = Math.floor(a / 1440) * 1440; X1 = Math.ceil(b / 1440 + .15) * 1440;
  resumo(n); botoes(); medir();
  if (ui.aba === 'equipes') telaEquipes(); if (ui.aba === 'premissas' && !$('vp').contains(document.activeElement)) telaPremissas(); if (ui.aba === 'alteracoes') telaAlteracoes();
}
function medir() {
  H = estreito() ? 62 : 36; const larg = estreito() ? $('cabt').clientWidth : $('dir').clientWidth || 600, z = +ui.zoom;
  PX = z && !estreito() ? z / 1440 : larg / (X1 - X0); const w = (X1 - X0) * PX;
  $('pista').style.height = V.length * H + 'px'; $('tela').style.width = $('hs').firstChild.style.width = w + 'px'; $('vazio').hidden = V.length > 0;
  const cal = CAL, e = M.deIso('2027-02-01T' + cal.entrada), s = M.deIso('2027-02-01T' + cal.saida), d = 1440 * PX;
  $('tela').style.background = d > 30 ? `repeating-linear-gradient(90deg,var(--linha) 0 1px,var(--fraca) 1px ${e * PX}px,transparent ${e * PX}px ${s * PX}px,var(--fraca) ${s * PX}px ${d}px)` : 'none';
  regua(); alt = -1; rolar();
}
function regua() {
  const c = $('cabt'), d = 1440 * PX, pas = Math.max(1, Math.ceil((estreito() ? 34 : 46) / d)); let o = '';
  for (let t = X0, i = 0; t < X1; t += 1440, i++) {
    if (i % pas === 0) { const s = SEM[new Date(M.EPOCA + t * 60000).getUTCDay()]; o += `<div class="dia num" style="left:${x(t)}px;width:${d * pas}px">${estreito() ? data(t).slice(0, 2) : d > 90 ? s + ' ' + data(t) : data(t)}</div>`; }
    if (d >= 500) { const k = d > 2000 ? 1 : 3; for (let q = k; q < 24; q += k) o += `<div class="num" style="left:${x(t + q * 60) - 8}px">${q}h</div>`; } else if (d > 100) for (const q of [8, 18]) o += `<div class="num sub" style="left:${x(t + q * 60) - 8}px">${q}h</div>`;
  }
  c.innerHTML = o; c.scrollLeft = $('dir').scrollLeft;
}
const equipeTxt = t => (t.equipe || []).filter(e => e.n).map(e => e.p + ' (' + e.n + ')').join(', ') || 'sem equipe';
function linhaEsq(v, i) {
  const cls = v.k + (v.t ? ' ' + v.t.disc : '') + (v.k === 'task' && v.r.atrasa ? ' at' : '') + (v.t && v.t.id === ui.sel ? ' sel' : ''), rec = estreito() ? { area: 0, disc: 8, m: 8, task: 10, s: 34 }[v.k] : { area: 0, disc: 12, m: 28, task: 24, s: 62 }[v.k];
  const seta = v.k === 'area' || v.k === 'disc' || v.k === 'task' ? `<button class="seta" data-a="abrir" aria-expanded="${!!v.ab}" aria-label="${v.ab ? 'Fechar' : 'Abrir'} ${h(v.nome || v.t.nome)}">${v.ab ? '▾' : '▸'}</button>` : '';
  const marca = ui.marca && v.k === 'task' ? `<input type="checkbox" data-a="marcar" aria-label="Selecionar" ${ui.marca.has(v.id) ? 'checked' : ''}>` : '';
  const nome = v.k === 'task' ? v.t.nome : v.nome, min = v.k === 'task' ? v.r.dur : v.m, av = v.k === 'task' && avisosDe(v.t).length;
  const quando = v.k === 'm' ? dh(v.s) : dh(v.s) + ' a ' + (data(v.s) === data(v.f) ? hora(v.f) : dh(v.f));
  return `<div class="r ${cls}" data-k="${h(v.id)}" data-t="${v.k}" style="top:${i * H}px"><span class="c1 num">${v.edt}</span><span class="nm" style="padding-left:${rec}px">${seta}${marca}<button data-a="ver" title="${h(nome)}">${av ? '<b class="verm" title="Tem aviso">! </b>' : ''}${h(nome)}${v.n ? ' <span class="sub num">' + v.n + '</span>' : ''}</button></span>` +
    (estreito() ? '' : `<span class="num">${min != null ? dur(min) : ''}</span><span class="num">${dh(v.s)}</span><span class="c5 num">${v.k === 'm' ? '' : dh(v.f)}</span><span class="c6 sub" title="${v.k === 'task' ? h(equipeTxt(v.t)) : ''}">${v.k === 'task' ? h(equipeTxt(v.t)) : ''}</span>`) +
    `<span class="mob num">${quando}${min != null ? ', ' + dur(min) : ''}${v.k === 'task' ? ', ' + h(equipeTxt(v.t)) : ''}</span><span class="mini"><i style="left:${(v.s - X0) / (X1 - X0) * 100}%;width:${(v.f - v.s) / (X1 - X0) * 100}%"></i></span></div>`;
}
function linhaDir(v, i) {
  const l = x(v.s), w = Math.max(3, x(v.f) - l), at = v.k === 'task' ? v.r.atrasa : v.k === 's' && v.r.atrasa && v.f > v.r.prazo;
  const cls = (v.k === 'area' || v.k === 'disc' ? 'g' : v.k === 'm' ? 'm' : v.k === 's' ? 's ' + v.t.disc : v.t.disc) + (at ? ' at' : '') + (v.t && v.t.id === ui.sel ? ' sel' : '');
  const horas = ui.aba === 'seq' ? dh(v.s) + ' a ' + (data(v.s) === data(v.f) ? hora(v.f) : dh(v.f)) : '';
  const rot = horas && v.k !== 'area' ? horas + (v.k === 'task' ? ', ' + equipeTxt(v.t) : '') : v.k === 'task' ? equipeTxt(v.t) + (v.t.resp ? ', ' + v.t.resp : '') : v.k === 'm' ? dh(v.s) : '';
  return `<div class="b ${cls}" style="top:${i * H}px" data-k="${h(v.id)}" data-t="${v.k}"><i data-a="ver" style="left:${l}px;width:${w}px"></i>${rot ? `<em style="left:${l + (v.k === 'm' ? 6 : w)}px">${h(rot)}</em>` : ''}</div>`;
}
function rolar() {
  if (!grade(ui.aba)) return; const r = $('rolo'), a = Math.max(0, Math.floor(r.scrollTop / H) - 6), b = Math.min(V.length, Math.ceil((r.scrollTop + r.clientHeight) / H) + 6);
  if (alt === a + ':' + b) return; alt = a + ':' + b; ui.topo[ui.aba] = r.scrollTop;
  const at = document.activeElement, fk = $('esq').contains(at) ? [at.closest('.r')?.dataset.k, at.dataset.a] : null;
  const vis = V.slice(a, b); $('esq').innerHTML = vis.map((v, i) => linhaEsq(v, a + i)).join('');
  if (fk) for (const e of $('esq').children) if (e.dataset.k === fk[0]) e.querySelector(`[data-a="${fk[1]}"]`)?.focus({ preventScroll: true });
  if (estreito()) { $('barras').innerHTML = $('setas').innerHTML = ''; return; }
  $('barras').innerHTML = `<div class="risco" style="left:${x(M.deIso(CAL.inicio))}px"></div><div class="risco" style="left:${x(M.deIso(CAL.fim))}px"></div>` + vis.map((v, i) => linhaDir(v, a + i)).join('');
  let s = ''; const liga = (de, i, cl) => { const p = V[de], q = V[i]; if (!p || Math.min(de, i) > b || Math.max(de, i) < a) return; const x1 = x(p.f), y1 = de * H + 18, x2 = x(q.s), y2 = i * H + (i > de ? 9 : 27); s += `<path class="${cl}" d="M${x1} ${y1}h6V${i > de ? y2 - 5 : y2 + 5}H${Math.max(x2 + 2, x2)}V${y2}m-3 ${i > de ? -4 : 4}l3 ${i > de ? 4 : -4}l3 ${i > de ? -4 : 4}"/>`; };
  vis.forEach((v, k) => { const i = a + k; if (v.k === 's' && v.j) liga(i - 1, i, ''); if (v.k === 'task') { for (const p of v.t.pred || []) if (indice.has(p)) liga(indice.get(p), i, ''); for (const p of v.r.filaDe) if (indice.has(p) && !(v.t.pred || []).includes(p)) liga(indice.get(p), i, 'fila'); } });
  $('setas').innerHTML = s;
  if (ui.aba === 'seq') { // ao descer a lista, a linha do tempo acompanha quando menos da metade das barras está à vista
    const d = $('dir'), e = X0 + d.scrollLeft / PX, f = e + d.clientWidth / PX, l = V.slice(Math.ceil(r.scrollTop / H), Math.floor((r.scrollTop + r.clientHeight) / H)).filter(v => v.k !== 'area');
    if (l.filter(v => v.s < f && v.f > e).length < l.length / 2) d.scrollLeft = x(l[0].s) - 60;
  }
}
function resumo(n) {
  let hh = 0, sub = 0, at = 0, av = 0, fim = -Infinity; for (const t of T.values()) { const r = R.res.get(t.id); hh += r.dur * r.gente.length / 60; sub += t.subs.length; at += r.atrasa; if (r.f > fim) fim = r.f; if (!r.atrasa && avisosDe(t).length) av++; }
  $('resumo').innerHTML = `${filtrando() ? nf(n) + ' de ' : ''}${pl(T.size, 'tarefa', 'tarefas')}, ${nf(sub)} subtarefas, ${nf(hh)} horas-homem. ` + (at ? `<button data-a="so-atrasa">${pl(at, 'tarefa passa do prazo', 'tarefas passam do prazo')}</button>` : 'Nenhuma tarefa passa do prazo.') + (av ? `<button data-a="so-aviso">${pl(av, 'outro aviso', 'outros avisos')}</button>` : '');
}
function botoes() {
  $('desf').disabled = !feito.length; $('refa').disabled = !refeito.length; const nm = mud.size;
  document.querySelector('[data-aba=alteracoes]').textContent = 'Alterações' + (nm ? ' (' + nm + ')' : '');
  const nf_ = Object.values(ui.f).filter(Boolean).length; $('bfil').textContent = 'Filtros' + (nf_ ? ' (' + nf_ + ')' : ''); $('bfil').setAttribute('aria-expanded', ui.filtros);
  $('bniv').textContent = nAbertos() > 8 ? 'Fechar tudo' : 'Abrir tudo';
  $('bsel').setAttribute('aria-pressed', !!ui.marca); $('bsel').textContent = ui.marca ? 'Sair da seleção' : 'Selecionar';
  const L = $('lote'); L.hidden = !ui.marca;
  if (ui.marca) { for (const i of ui.marca) if (!T.has(i)) ui.marca.delete(i); const n = ui.marca.size, d = n ? '' : 'disabled';
    L.innerHTML = `<span class="num">${pl(n, 'selecionada', 'selecionadas')}</span><button data-a="marcar-todas">Todas da lista</button><button data-a="lote-retirar" ${d}>Retirar</button>
    <select id="lote-eq" aria-label="Trocar equipe" ${d}><option value="">Trocar equipe</option>${opEquipes()}</select><select id="lote-resp" aria-label="Trocar responsável" ${d}><option value="">Trocar responsável</option>${resps().map(r => `<option>${h(r)}</option>`).join('')}</select>`; }
}
const resps = () => [...new Set([...T.values()].map(t => t.resp).filter(Boolean))].sort((a, b) => a.localeCompare(b));
const opEquipes = s => [...E.keys()].sort((a, b) => a.localeCompare(b)).map(k => `<option ${k === s ? 'selected' : ''}>${h(k)}</option>`).join('');
const op = (l, s) => l.map(([v, n]) => `<option value="${h(v)}" ${v === s ? 'selected' : ''}>${h(n)}</option>`).join('');
function filtros() {
  const f = ui.f; $('filtros').hidden = !ui.filtros; if (!ui.filtros) return;
  $('filtros').innerHTML = `<select id="f-area" aria-label="Área">${op([['', 'Todas as áreas'], ...B.area.map(a => [a.id, a.nome])], f.area || '')}</select><select id="f-disc" aria-label="Disciplina">${op([['', 'Todas as disciplinas'], ...Object.entries(DISC)], f.disc || '')}</select>
  <select id="f-resp" aria-label="Responsável">${op([['', 'Todos os responsáveis'], ...resps().map(r => [r, r])], f.resp || '')}</select><select id="f-equipe" aria-label="Equipe"><option value="">Todas as equipes</option>${opEquipes(f.equipe)}</select>
  <select id="f-sit" aria-label="Situação">${op([['', 'Qualquer situação'], ['atrasa', 'Passa do prazo'], ['aviso', 'Com aviso'], ['alta', 'Prioridade alta'], ['est', 'Horas ou pessoas estimadas'], ['mud', 'Alteradas por mim']], f.sit || '')}</select><input id="f-dia" type="date" aria-label="Trabalhando no dia" value="${h(f.dia || '')}"><button class="borda" data-a="limpar">Limpar filtros</button>`;
}

// ---------- painel da tarefa ----------
const opArea = s => op(B.area.map(a => [a.id, a.nome]), s), opDisc = s => op(Object.entries(DISC), s);
function painel() {
  const d = $('det'), t = ui.sel && T.get(ui.sel), ab = !!(t || ui.nova); const era = d.dataset.id; d.hidden = !ab; $('main').classList.toggle('aberto', ab);
  if (!ab) { d.dataset.id = ''; d.innerHTML = ''; medir(); return; }
  $('dl-resp').innerHTML = resps().map(r => `<option value="${h(r)}">`).join('');
  const topo = d.scrollTop; d.innerHTML = t ? htmlTarefa(t) : htmlNova(ui.nova); d.dataset.id = t ? t.id : 'nova'; d.scrollTop = era === d.dataset.id ? topo : 0; medir();
}
function htmlDatas(t) {
  const r = R.res.get(t.id), av = avisosDe(t), g = r.gente.map(([p, i]) => nomePessoa(p, i));
  return `<div class="datas ${r.atrasa ? 'at' : ''}"><b class="num">${dh(r.s)} a ${dh(r.f)}</b><span>${dur(r.dur)}, ${pl(r.gente.length, 'pessoa', 'pessoas')}, ${nf(r.dur * r.gente.length / 60)} horas-homem</span></div>` +
    (av.length ? `<p class="verm" style="margin-top:8px">${av.map(h).join('<br>')}</p>` : '') + (g.length ? `<p class="nota" style="margin-top:8px">Quem faz: ${h(g.join(', '))}</p>` : '');
}
const htmlEspera = t => { const f = [...R.res.get(t.id).filaDe].filter(i => !(t.pred || []).includes(i)); return f.length ? `Fila da equipe: antes, as mesmas pessoas fazem ${h(f.map(i => edt.get(i) + ' ' + T.get(i)?.nome).join('; '))}. A página refaz essa fila sozinha.` : ''; };
function htmlTarefa(t) {
  const mudou = mud.has('tarefas/' + t.id);
  return `<div class="l"><span class="num sub" id="o-edt">EDT ${edt.get(t.id)}${t.num ? ', nº ' + h(t.num) : ''}</span><span class="vao"></span><button data-a="fechar">Fechar</button></div>
  <label class="c">Tarefa<textarea id="e-nome" rows="2">${h(t.nome)}</textarea></label>
  <div id="o-datas">${htmlDatas(t)}</div>
  <div class="campos"><label class="c">Área<select id="e-area">${opArea(t.area)}</select></label><label class="c">Disciplina<select id="e-disc">${opDisc(t.disc)}</select></label>
    <label class="c">Responsável<input id="e-resp" list="dl-resp" autocomplete="off" value="${h(t.resp)}"></label><label class="c">Prioridade<select id="e-prior">${op(['', 'Alta', 'Média', 'Baixa', 'Não classificada'].map(v => [v, v || 'Sem prioridade']), t.prior || '')}</select></label>
    <label class="c">Duração total<input id="e-dur" value="${dur(M.duracao(t))}"><small>Ex.: 45min, 1h30, 8h</small></label><label class="c">Horário<select id="e-modo">${op([['dia', 'Só no turno'], ['24h', 'Direto, 24 horas']], t.modo || 'dia')}</select></label>
    <label class="c t">Não começar antes de<input id="e-desde" type="datetime-local" value="${h(t.desde || '')}"></label>
    <label class="c t">Espera a liberação de<select id="e-lib">${op([['', 'Nenhuma'], ...LIB.map(l => [l.id, l.nome])], t.lib || '')}</select></label></div>
  <div class="bloco"><h3>Equipe</h3>${(t.equipe || []).map((e, i) => `<div><div class="lin"><select id="q-p-${i}" aria-label="Equipe">${opEquipes(e.p)}</select><input id="q-n-${i}" type="number" min="1" max="60" style="width:74px;flex:none" aria-label="Pessoas" value="${e.n}"><button data-a="eq-tirar" data-i="${i}" aria-label="Retirar equipe">Retirar</button></div>
    <details ${e.fixo ? 'open' : ''}><summary>${e.fixo ? 'Pessoas escolhidas' : 'Escolher as pessoas'}</summary><div class="gente">${Array.from({ length: E.get(e.p)?.n || 0 }, (_, k) => `<label><input type="checkbox" id="g-${i}-${k}" ${e.fixo && e.w?.includes(k) ? 'checked' : ''}>${h(nomePessoa(e.p, k).replace(e.p + ' ', 'Pessoa '))}</label>`).join('')}</div></details></div>`).join('')}<button class="borda" data-a="eq-add">Adicionar equipe</button></div>
  <div class="bloco"><h3>Predecessoras</h3>${(t.pred || []).map(p => `<div class="chip"><span>${T.has(p) ? `${edt.get(p)} ${h(T.get(p).nome)}` : 'Tarefa retirada'}</span><button data-a="pred-tirar" data-p="${h(p)}">Retirar</button></div>`).join('')}
    <input id="pbusca" type="search" placeholder="Adicionar: digite o EDT ou o nome" aria-label="Adicionar predecessora" autocomplete="off"><div class="achados" id="pachados" hidden></div><p class="nota" id="o-fila">${htmlEspera(t)}</p>
    ${(sucess.get(t.id) || []).length ? `<p class="nota">Esperam por ela: ${h(sucess.get(t.id).map(i => edt.get(i) + ' ' + T.get(i).nome).join('; '))}</p>` : ''}</div>
  <div class="bloco"><h3>Subtarefas (${t.subs.length})</h3>${t.subs.length < 6 ? '<p class="nota">Menos de 6 subtarefas nesta tarefa.</p>' : ''}<ol id="subs">${htmlSubs(t)}</ol><button class="borda" data-a="s-add">Adicionar subtarefa</button></div>
  <label class="c">Observação<textarea id="e-obs">${h(t.obs)}</textarea></label>${t.est ? `<p class="nota">${t.est === 'hp' ? 'Horas e pessoas estimadas' : t.est === 'h' ? 'Horas estimadas' : 'Pessoas estimadas'} na versão 1: não estavam na planilha.</p>` : ''}
  <div class="l"><button class="borda" data-a="duplicar">Duplicar</button>${mudou && baseT.has(t.id) ? '<button class="borda" data-a="original">Voltar à versão 1</button>' : ''}<button class="perigo" data-a="retirar">Retirar tarefa</button></div>`;
}
function htmlSubs(t) {
  const r = R.res.get(t.id); let de = 0;
  return t.subs.map((s, j) => { const [a, b] = M.datasSub(r, R.tz, de, s[1]); de += s[1]; return `<li class="${ui.foco === j ? 'foco' : ''}"><input id="s-n-${j}" aria-label="Subtarefa ${j + 1}" value="${h(s[0])}"><input id="s-m-${j}" aria-label="Duração" value="${dur(s[1])}"><div><span class="num sub" id="s-d-${j}" style="flex:1">${dh(a)} a ${dh(b)}</span><button data-a="s-sobe" data-j="${j}" ${j ? '' : 'disabled'} aria-label="Subir">↑</button><button data-a="s-desce" data-j="${j}" ${j < t.subs.length - 1 ? '' : 'disabled'} aria-label="Descer">↓</button><button data-a="s-tirar" data-j="${j}">Retirar</button></div></li>`; }).join('');
}
// Atualiza só o que é calculado, sem mexer no campo em que a pessoa está digitando.
function atualizarPainel() {
  const t = ui.sel && T.get(ui.sel); if (!t || $('det').dataset.id !== t.id) return; const r = R.res.get(t.id);
  $('o-datas').innerHTML = htmlDatas(t); $('o-fila').innerHTML = htmlEspera(t); $('o-edt').textContent = 'EDT ' + edt.get(t.id) + (t.num ? ', nº ' + t.num : ''); if (document.activeElement !== $('e-dur')) $('e-dur').value = dur(M.duracao(t));
  let de = 0; t.subs.forEach((s, j) => { const c = $('s-d-' + j); if (c) { const [a, b] = M.datasSub(r, R.tz, de, s[1]); c.textContent = dh(a) + ' a ' + dh(b); const m = $('s-m-' + j); if (document.activeElement !== m) m.value = dur(s[1]); } de += s[1]; });
}
function modeloPara(disc, nome) { const l = B.modelo.filter(m => m.disc === disc), n = String(nome).toUpperCase(); return l.find(m => m.rx !== '.' && new RegExp(m.rx, 'i').test(n)) || l.at(-1); }
function htmlNova(n) {
  const mods = B.modelo.filter(m => m.disc === n.disc), m = n.modelo && mods.find(x => x.nome === n.modelo) || modeloPara(n.disc, n.nome);
  return `<div class="l"><h2>Nova tarefa</h2><span class="vao"></span><button data-a="fechar">Fechar</button></div>
  <label class="c">Tarefa<textarea id="n-nome" rows="2" placeholder="Ex.: TROCA DO ROLAMENTO DO TRANSPORTADOR 1215">${h(n.nome)}</textarea></label>
  <div class="campos"><label class="c">Área<select id="n-area">${opArea(n.area)}</select></label><label class="c">Disciplina<select id="n-disc">${opDisc(n.disc)}</select></label>
  <label class="c">Responsável<input id="n-resp" list="dl-resp" autocomplete="off" value="${h(n.resp)}"></label><label class="c">Duração total<input id="n-dur" value="${h(n.dur)}"><small>Ex.: 45min, 1h30, 8h</small></label>
  <label class="c">Equipe<select id="n-p"><option value="">Escolha</option>${opEquipes(n.p)}</select></label><label class="c">Pessoas<input id="n-n" type="number" min="1" max="60" value="${h(n.n)}"></label>
  <label class="c t">Modelo de subtarefas<select id="n-modelo">${op([['', 'Pelo nome da tarefa: ' + m.nome.toLowerCase()], ...mods.map(x => [x.nome, x.nome.toLowerCase()])], n.modelo || '')}</select></label></div>
  <div><p class="nota">Ela entra com estas ${m.subs.length} subtarefas, uma ligada na outra. Depois de criar, dá para mudar todas.</p><ol class="nota" style="padding-left:20px;margin:6px 0 0">${m.subs.map(s => `<li>${h(s[0].replace('{o}', 'item'))}</li>`).join('')}</ol></div>
  <p class="verm" id="n-erro" hidden></p><button class="cheio" data-a="criar">Criar tarefa</button><p class="nota">Ela ocupa a primeira vaga livre da equipe e não empurra as que já estão marcadas. Predecessoras são ligadas no painel da tarefa.</p>`;
}
function criar() {
  const n = ui.nova, min = lerDur(n.dur), erro = !n.nome.trim() ? 'Escreva o nome da tarefa.' : !min || min < 6 ? 'Informe a duração, com pelo menos 6 minutos.' : !n.p ? 'Escolha a equipe.' : '';
  $('n-erro').hidden = !erro; $('n-erro').textContent = erro; if (erro) return;
  const m = n.modelo && B.modelo.find(x => x.disc === n.disc && x.nome === n.modelo) || modeloPara(n.disc, n.nome), q = M.dividir(min, m.subs), nome = n.nome.trim().replace(/\s+/g, ' ');
  const t = { id: 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), o: Date.now(), area: n.area, disc: n.disc, nome, resp: n.resp.trim(), equipe: [{ p: n.p, n: Math.max(1, +n.n || 1) }], subs: m.subs.map((s, i) => [s[0].replace('{o}', nome), q[i]]) };
  if (n.disc === 'P') t.desde = CAL.inicio; else t.lib = n.area; if (n.num) t.num = n.num; if (n.obs) t.obs = n.obs; if (n.fora != null) t.fora = n.fora;
  if (!salvarT(t, 'Tarefa criada.')) return; ui.nova = null; ir(t.id);
}
function ir(id) {                       // abre os grupos, seleciona e rola até a tarefa
  const t = T.get(id); if (!t) return; ui.sel = id; ui.nova = null; ui.foco = null; if (!grade(ui.aba)) aba('gantt'); if (filtrando() && !passaFiltro(t)) { ui.busca = $('busca').value = ''; ui.f = {}; filtros(); }
  for (const k of [t.area, t.area + '.' + t.disc, 'q:' + t.area]) ui.abertos[k] = 1; desenhar(); painel(); const i = indice.get(id), r = $('rolo'); if (i != null && (i * H < r.scrollTop || i * H > r.scrollTop + r.clientHeight - 80)) r.scrollTop = i * H - 120; levarTempo(R.res.get(id).s); rolar();
}
const levarTempo = t => { const d = $('dir'), p = x(t); if (p < d.scrollLeft || p > d.scrollLeft + d.clientWidth - 80) d.scrollLeft = p - 60; };
function acharPred() {
  const q = semAcento($('pbusca').value).split(/\s+/).filter(Boolean), c = $('pachados'), t = T.get(ui.sel); c.hidden = !q.length; if (!q.length) return;
  const l = []; for (const o of T.values()) { if (o.id === t.id || (t.pred || []).includes(o.id)) continue; const e = edt.get(o.id); if (q.length === 1 && e === q[0]) l.unshift(o); else if (q.every(w => semAcento(e + ' ' + (o.num || '') + ' ' + o.nome).includes(w))) l.push(o); if (l.length > 60) break; }
  c.innerHTML = l.slice(0, 12).map(o => `<button data-a="pred-add" data-p="${h(o.id)}"><b class="num">${edt.get(o.id)}</b> ${h(o.nome)}<br><span class="sub num">termina ${dh(R.res.get(o.id).f)}</span></button>`).join('') || '<p class="nota" style="padding:10px">Nada encontrado.</p>';
}

// ---------- outras abas ----------
function aba(a) {
  const topo = ui.topo[a], g = grade(a); ui.aba = a; $('vg').classList.toggle('seq', a === 'seq'); $('cab1').textContent = a === 'seq' ? 'Nº' : 'EDT'; document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === a)); $('vg').hidden = !g; $('ve').hidden = a !== 'equipes'; $('vp').hidden = a !== 'premissas'; $('va').hidden = a !== 'alteracoes'; $('vs').hidden = a !== 'semana';
  if (!g) ui.sel = ui.nova = null; if (a === 'seq') ui.marca = ui.nova = null; painel(); desenhar();
  if (g) { $('rolo').scrollTop = topo || 0; if (a === 'seq' && topo == null && V[1]) levarTempo(V[1].s); rolar(); }
}
function usoEquipes() {
  const u = new Map(); for (const k of E.keys()) u.set(k, { n: 0, hh: 0, at: 0, max: 0, fim: null, dias: {} });
  for (const t of T.values()) { const r = R.res.get(t.id); for (const e of t.equipe || []) { const o = u.get(e.p); if (!o) continue; o.n++; o.max = Math.max(o.max, e.n); o.at += r.atrasa; o.hh += r.dur * e.n / 60; o.fim = Math.max(o.fim ?? -1e9, r.f); } }
  for (const [k, l] of R.ocup) { const o = u.get(k.split('|')[0]); if (!o) continue; for (const i of l) for (let d = Math.floor(i.s / 1440); d * 1440 < i.f; d++) { const a = Math.max(i.s, d * 1440), b = Math.min(i.f, d * 1440 + 1440); o.dias[d] = (o.dias[d] || 0) + (R.res.get(i.id).dia ? R.tz.paraUtil(b) - R.tz.paraUtil(a) : b - a); } }
  return u;
}
const rot = { contrato: 'Quantidade do contrato', estimado: 'Quantidade a confirmar', prod: 'Operação e apoio', nova: 'Adicionada por você' };
function guardarFoco(el, fn) { const a = document.activeElement, id = el.contains(a) ? a.id : null, s = el.scrollTop; fn(); el.scrollTop = s; if (id) $(id)?.focus({ preventScroll: true }); }
function telaEquipes() {
  const u = usoEquipes(), d0 = Math.floor(M.deIso(CAL.inicio) / 1440) + 1, d1 = Math.floor(M.deIso(CAL.fim) / 1440), L = [...E.entries()].sort((a, b) => ['nova', 'estimado', 'contrato', 'prod'].indexOf(a[1].tipo) - ['nova', 'estimado', 'contrato', 'prod'].indexOf(b[1].tipo) || a[0].localeCompare(b[0]));
  guardarFoco($('ve'), () => $('ve').innerHTML = `<div class="pag"><div><h2>Equipes e pessoas</h2><p class="sub" style="max-width:70ch;margin-top:8px">Mude a quantidade e o Gantt redistribui o serviço da equipe, sem colocar a mesma pessoa em duas tarefas. As barras mostram a ocupação de cada dia, de ${data(d0 * 1440)} a ${data(d1 * 1440)}.</p></div>
  <div class="lin" style="max-width:640px"><input id="ne-nome" placeholder="Nome da nova equipe" aria-label="Nome da nova equipe"><input id="ne-n" type="number" min="1" max="99" value="2" style="width:80px;flex:none" aria-label="Pessoas"><button class="cheio" data-a="ne-add">Adicionar equipe</button></div>
  <div>${L.map(([k, e], i) => { const o = u.get(k), id = i, cap = e.n * R.tz.util; let b = ''; for (let d = d0; d <= d1; d++) { const p = cap ? Math.min(1, (o.dias[d] || 0) / cap) : 0; b += `<i class="${p > .9 ? 'ch' : ''}" style="height:${Math.round(p * 100)}%" title="${data(d * 1440)}: ${Math.round(p * 100)}%"></i>`; }
    return `<div class="eq" data-e="${h(k)}"><div><b>${h(k)}</b><br><span class="nota">${rot[e.tipo] || ''}</span></div><div class="passo"><button data-a="eq-menos" id="em-${id}" aria-label="Uma pessoa a menos" ${e.n > 1 ? '' : 'disabled'}>−</button><input id="en-${id}" class="num" data-n type="number" min="1" max="99" value="${e.n}" aria-label="Pessoas"><button data-a="eq-mais" id="ep-${id}" aria-label="Uma pessoa a mais">+</button></div>
    <div class="carga" role="img" aria-label="Ocupação por dia">${b}</div><div class="inf num" style="font-size:14px">${pl(o.n, 'tarefa', 'tarefas')}, ${nf(o.hh)} HH${o.fim != null ? '<br>termina ' + dh(o.fim) : ''}${o.at ? `<br><span class="verm">${pl(o.at, 'passa do prazo', 'passam do prazo')}</span>` : ''}${o.max > e.n ? `<br><span class="verm">Uma tarefa pede ${o.max} pessoas</span>` : ''}</div>
    <div class="l"><button data-a="eq-gente">${ui.eqAberta === k ? 'Fechar' : 'Pessoas'}</button><button data-a="eq-tarefas" ${o.n ? '' : 'hidden'}>Tarefas</button><button class="perigo" data-a="eq-retirar" ${o.n ? 'hidden' : ''}>Retirar</button></div>
    ${ui.eqAberta === k ? `<div class="nomes">${Array.from({ length: e.n }, (_, j) => `<div class="lin"><input id="gn-${j}" data-g="${j}" placeholder="Pessoa ${dois(j + 1)}" aria-label="Nome da pessoa ${j + 1}" value="${h(e.nomes?.[j] || '')}"><button data-a="gente-tirar" data-g="${j}" ${e.n > 1 ? '' : 'disabled'}>Retirar</button></div>`).join('')}</div>` : ''}</div>`; }).join('')}</div></div>`);
}
function salvarEquipe(k, muda, msg) { const e = E.get(k), { doc, t, ...r } = e, n = { ...copia(r), ...muda }; if (n.nomes) n.nomes = Array.from({ length: n.n }, (_, i) => n.nomes[i] || ''); const b = baseE.get(k), igual = b && b.n === n.n && !(n.nomes || []).some(Boolean); return gravar([[eqPath(k), igual ? null : n]], msg); }
function telaPremissas() {
  guardarFoco($('vp'), () => $('vp').innerHTML = `<div class="pag"><h2>Turno e prazos</h2>
  <div class="campos" style="max-width:720px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${[['entrada', 'Entrada'], ['almoco', 'Início do almoço'], ['volta', 'Volta do almoço'], ['saida', 'Saída']].map(([k, n]) => `<label class="c">${n}<input id="c-${k}" type="time" value="${CAL[k]}"></label>`).join('')}</div>
  <div class="campos" style="max-width:720px"><label class="c">Início da parada<input id="c-inicio" type="datetime-local" value="${CAL.inicio}"></label><label class="c">Fim da parada<input id="c-fim" type="datetime-local" value="${CAL.fim}"></label></div>
  <p class="nota" style="max-width:70ch">O turno vale para mecânica e elétrica, todos os dias da parada. A produção segue as datas dos Gantts do pátio, da prensa e do acabamento.</p>
  <div class="tab"><h3>Liberação e prazo de cada área</h3>${LIB.map(l => `<div class="lib"><b>${h(l.nome)}</b><label class="c">Liberada para manutenção<input type="datetime-local" id="l-data-${l.id}" value="${l.data}"></label><label class="c">Prazo para terminar<input type="datetime-local" id="l-prazo-${l.id}" value="${l.prazo}"></label></div>`).join('')}</div>
  <div class="tab"><h3>O que é estimativa</h3><ul class="txt"><li>Turno, liberações e prazos acima são premissas da versão 1 e ainda precisam do seu ok.</li><li>147 tarefas tiveram a hora estimada e 169 a quantidade de pessoas, porque a planilha de serviços não trazia. No filtro de situação elas aparecem como estimadas.</li><li>Nas equipes marcadas como "a confirmar", a quantidade é o mínimo que coube no prazo.</li><li>As subtarefas vieram de modelos por tipo de serviço.</li><li>A página não verifica duas equipes no mesmo equipamento, nem ponte rolante, plataforma e andaime.</li></ul></div></div>`);
}
const campo = { nome: 'nome', area: 'área', disc: 'disciplina', resp: 'responsável', prior: 'prioridade', equipe: 'equipe', modo: 'horário', desde: 'data mínima', lib: 'liberação', pred: 'predecessoras', subs: 'subtarefas ou duração', obs: 'observação' };
let certeza = false;
function telaAlteracoes() {
  const L = []; for (const [p, d] of mud) {
    const [c, id] = p.split('/'); let tit, o;
    if (c === 'tarefas') { const b = baseT.get(id); if (d.x) { tit = 'Retirada'; o = b?.nome; } else if (!b) { tit = 'Adicionada'; o = d.nome; } else { tit = 'Editada: ' + Object.keys(campo).filter(k => canon(d[k] ?? null) !== canon(b[k] ?? null)).map(k => campo[k]).join(', '); o = d.nome; } }
    else if (c === 'equipes') { const b = baseE.get(d.id); tit = d.x ? 'Equipe retirada' : b ? (b.n !== d.n ? `Equipe de ${b.n} para ${pl(d.n, 'pessoa', 'pessoas')}` : 'Nomes da equipe') : 'Equipe adicionada, ' + pl(d.n, 'pessoa', 'pessoas'); o = d.id; }
    else { tit = 'Turno e prazos'; o = id === 'cal' ? 'Turno, início e fim da parada' : 'Liberação e prazo das áreas'; }
    L.push(`<div class="mud"><div><span class="nota">${h(tit)}</span><br>${h(o)}</div><button class="borda" data-a="volta1" data-p="${h(p)}">Voltar</button></div>`);
  }
  const usados = new Set([...T.values()].map(t => t.fora).filter(x => x != null));
  $('va').innerHTML = `<div class="pag"><div><h2>Alterações sobre a versão 1</h2><p class="sub" style="margin-top:8px">${L.length ? pl(L.length, 'item diferente', 'itens diferentes') + ' da planilha entregue.' : 'Nada mudou ainda. O que você adicionar, editar ou retirar aparece aqui.'}</p></div>
  <div class="l"><button class="borda" data-a="excel" ${$('excel').hidden ? 'hidden' : ''}>Baixar Excel</button>${L.length ? (certeza ? '<span>Voltar tudo à versão 1?</span><button class="perigo" data-a="zerar-sim">Sim, voltar tudo</button><button data-a="zerar-nao">Não</button>' : '<button class="borda" data-a="zerar">Voltar tudo à versão 1</button>') : ''}</div><div>${L.join('')}</div>
  <div><h2>Itens que ficaram fora do Gantt</h2><p class="sub" style="margin:8px 0 12px;max-width:70ch">Linhas das planilhas que não viraram tarefa, com o motivo. Se alguma for serviço da parada, inclua.</p>${B.fora.map((f, i) => `<div class="mud"><div>${h(f.nome || 'Sem descrição')}<br><span class="nota">${f.num ? 'nº ' + h(f.num) + ', ' : ''}${h(f.resp)}. ${h(f.por)}</span></div>${usados.has(i) ? '<span class="sub">Incluída</span>' : `<button class="borda" data-a="incluir" data-i="${i}">Incluir</button>`}</div>`).join('')}</div></div>`;
}

// ---------- Excel ----------
const script = u => new Promise((ok, no) => { const s = document.createElement('script'); s.src = u; s.onload = ok; s.onerror = no; document.head.append(s); });
function planilha() {
  const l = [['ID', 'EDT', 'Nível', 'Nome', 'Duração (h)', 'Início', 'Fim', 'Predecessoras', 'Equipe', 'Pessoas', 'Quem faz', 'Horas-homem', 'Responsável', 'Prioridade', 'Prazo da área', 'Passa do prazo', 'Observação']], niv = [null], g = grupos(), pri = new Map(), ult = new Map(), dep = [];
  const ser = t => ({ t: 'n', v: M.EPOCA / 864e5 + 25569 + t / 1440, z: 'dd/mm/yyyy hh:mm' }); let n = 0, ai = 1;
  const add = (nivel, lin) => { n++; l.push([n, ...lin]); niv.push({ level: Math.min(nivel - 1, 7) }); return n; };
  const ext = L => [ser(Math.min(...L.map(t => R.res.get(t.id).s))), ser(Math.max(...L.map(t => R.res.get(t.id).f)))];
  add(1, ['1', 1, 'MARCOS DA PARADA', '', ser(M.deIso(CAL.inicio)), ser(M.deIso(CAL.fim))]); const mc = [['INÍCIO DA PARADA', M.deIso(CAL.inicio)], ...LIB.map(x => ['LIBERAÇÃO PARA MANUTENÇÃO - ' + x.nome, R.liberacao(x.id), x.id]), ['FIM DA PARADA', M.deIso(CAL.fim)]], lid = {};
  mc.forEach((m, i) => { const k = add(2, ['1.' + (i + 1), 2, m[0], 0, ser(m[1]), ser(m[1])]); if (m[2]) lid[m[2]] = k; });
  for (const a of B.area) { ai++; const ds = g.get(a.id), tot = [...ds.P, ...ds.M, ...ds.E]; if (!tot.length) continue; add(1, [ai + '', 1, a.nome, '', ...ext(tot)]); let di = 0;
    for (const d of ['P', 'M', 'E']) { if (!ds[d].length) continue; di++; add(2, [ai + '.' + di, 2, DISC[d].toUpperCase(), '', ...ext(ds[d])]);
      for (const t of ds[d]) { const r = R.res.get(t.id), q = r.gente.map(([p, i]) => nomePessoa(p, i)).join('; '), eq = (t.equipe || []).map(e => e.p).join('; '), e = edt.get(t.id);
        add(3, [e, 3, t.nome, r.dur / 60, ser(r.s), ser(r.f), '', eq, r.gente.length, q, r.dur * r.gente.length / 60, t.resp, t.prior || '', r.prazo != null ? ser(r.prazo) : '', r.atrasa ? 'SIM' : '', t.obs || '']); let de = 0;
        t.subs.forEach((s, j) => { const [a, b] = M.datasSub(r, R.tz, de, s[1]); de += s[1]; const k = add(4, [e + '.' + (j + 1), 4, s[0], s[1] / 60, ser(a), ser(b), j ? n + '' : '', eq, r.gente.length, q, s[1] * r.gente.length / 60, t.resp]); if (!j) { pri.set(t.id, k); dep.push([k, t, r]); } ult.set(t.id, k); });
        if (!t.subs.length) { ult.set(t.id, n); dep.push([n, t, r]); } } } }
  for (const [k, t, r] of dep) l[k][7] = [...new Set([...(t.lib && lid[t.lib] ? [lid[t.lib]] : []), ...[...(t.pred || []), ...r.filaDe].map(p => ult.get(p)).filter(Boolean)])].sort((a, b) => a - b).join(';');
  return { l, niv };
}
async function excel() {
  avisar('Montando o Excel.');
  try {
    if (!window.XLSX) await script('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
    const { l, niv } = planilha(), ws = XLSX.utils.aoa_to_sheet(l); ws['!rows'] = niv.map(x => x || {}); ws['!cols'] = [6, 10, 6, 70, 11, 16, 16, 16, 28, 9, 40, 12, 24, 12, 16, 13, 50].map(w => ({ wch: w })); ws['!autofilter'] = { ref: 'A1:Q' + l.length };
    const u = usoEquipes(), we = XLSX.utils.aoa_to_sheet([['Equipe', 'Pessoas', 'Situação', 'Tarefas', 'Horas-homem', 'Nomes'], ...[...E].map(([k, e]) => [k, e.n, rot[e.tipo] || '', u.get(k).n, Math.round(u.get(k).hh * 10) / 10, (e.nomes || []).filter(Boolean).join('; ')])]); we['!cols'] = [34, 9, 24, 9, 13, 50].map(w => ({ wch: w }));
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Gantt'); XLSX.utils.book_append_sheet(wb, we, 'Equipes');
    await baixar.save({ filename: 'Gantt_Parada_2027_MDF02.xlsx', data: XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }) }); avisar('Excel pronto.');
  } catch (e) { avisar(e?.code === 'declined' ? 'O arquivo não foi baixado.' : 'Não foi possível baixar aqui. Tente pelo navegador do computador.'); }
}
let baixar = null;

// ---------- avisos e eventos ----------
let tAviso = 0; const esconderAviso = () => { $('aviso').hidden = true; };
function avisar(m, desf) { const a = $('aviso'); a.innerHTML = `<span>${h(m)}</span>` + (desf ? '<button data-a="desfazer">Desfazer</button>' : ''); a.hidden = false; clearTimeout(tAviso); tAviso = setTimeout(esconderAviso, desf ? 9000 : 5000); }
const semBase = t => { for (const e of t.equipe || []) if (!e.fixo) delete e.w; };
function novaTarefa(extra) { const s = ui.sel && T.get(ui.sel); ui.nova = { nome: '', area: s?.area || ui.f.area || 'patio', disc: s?.disc || ui.f.disc || 'M', resp: s?.resp || ui.f.resp || '', dur: '4h', p: s?.equipe?.[0]?.p || ui.f.equipe || '', n: 2, modelo: '', ...extra }; ui.sel = null; painel(); alt = -1; rolar(); $('n-nome').focus(); }

const A = {
  desfazer: () => andar(feito, refeito, 1), refazer: () => andar(refeito, feito, 2), excel, entrar: () => { if (!db) return; if (!edita) return $('login').showModal(); if (pend.size || indo.size) return avisar('Ainda há alteração sendo salva. Espere um instante.'); db.sair(); window.SEMANA?.esquecer(); modo(false); parado(); }, 'login-nao': () => $('login').close(), senha: () => $('troca').showModal(), 'troca-nao': () => $('troca').close(), subir: () => { const l = daqui(); if (!l.length || !gravar(l, 'Alterações deste aparelho enviadas.') && !pronto) return; try { localStorage.removeItem(LOCAL); } catch {} $('subir').hidden = true; }, resalvar: () => { erroSalvar = false; escoar(); },
  nova: () => novaTarefa(), criar, fechar: () => { ui.sel = ui.nova = null; ui.foco = null; painel(); },
  filtros: () => { ui.filtros = !ui.filtros; filtros(); botoes(); medir(); }, limpar: () => { ui.f = {}; ui.busca = $('busca').value = ''; filtros(); desenhar(); },
  'so-atrasa': () => { ui.f = { sit: 'atrasa' }; ui.filtros = true; ui.topo = {}; filtros(); aba(grade(ui.aba) ? ui.aba : 'gantt'); }, 'so-aviso': () => { ui.f = { sit: 'aviso' }; ui.filtros = true; ui.topo = {}; filtros(); aba(grade(ui.aba) ? ui.aba : 'gantt'); },
  selecionar: () => { ui.marca = ui.marca ? null : new Set(); botoes(); alt = -1; rolar(); },
  nivel: () => { if (nAbertos() > 8) ui.abertos = {}; else for (const a of B.area) { ui.abertos[a.id] = 1; for (const d in DISC) ui.abertos[a.id + '.' + d] = 1; } if ($('bniv').textContent === 'Fechar tudo') ui.abertos = {}; desenhar(); },
  abrir: (b, k, t) => { const id = t === 'task' ? 't:' + k : k, v = V.find(v => v.id === k); ui.abertos[id] = v.ab ? 0 : 1; desenhar(); },
  ver: (b, k, t) => { if (t === 'area' || t === 'disc') return A.abrir(b, k, t); if (t === 'm') return aba('premissas'); if (ui.marca && t === 'task') return A.marcar(b, k); const [id, j] = k.split('#'); ui.nova = null; ui.sel = id; ui.foco = j != null ? +j : null; painel(); alt = -1; levarTempo(R.res.get(id).s); rolar(); if (j != null) $('s-n-' + j)?.scrollIntoView({ block: 'center' }); },
  marcar: (b, k) => { ui.marca.has(k) ? ui.marca.delete(k) : ui.marca.add(k); botoes(); alt = -1; rolar(); },
  'marcar-todas': () => { ui.marca = new Set([...T.values()].filter(t => !filtrando() || passaFiltro(t)).map(t => t.id)); botoes(); alt = -1; rolar(); }, 'lote-retirar': () => retirar([...ui.marca]),
  retirar: () => { const id = ui.sel; ui.sel = null; painel(); retirar([id]); }, original: () => { gravar([['tarefas/' + ui.sel, null]], 'Tarefa voltou à versão 1.'); painel(); },
  duplicar: () => { const t = copia(T.get(ui.sel)); t.id = 'n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); t.o = Date.now(); delete t.q; delete t.num; delete t.extra; delete t.fora; semBase(t); t.nome += ' (CÓPIA)'; if (salvarT(t, 'Tarefa duplicada.')) ir(t.id); },
  'eq-add': () => { mudarT(ui.sel, t => (t.equipe = t.equipe || []).push({ p: [...E.keys()].find(k => !t.equipe.some(e => e.p === k)) || [...E.keys()][0], n: 1 })); painel(); $('q-p-' + (T.get(ui.sel).equipe.length - 1))?.focus(); }, 'eq-tirar': b => { mudarT(ui.sel, t => t.equipe.splice(+b.dataset.i, 1), 'Equipe retirada da tarefa.'); painel(); },
  'pred-tirar': b => { mudarT(ui.sel, t => t.pred = t.pred.filter(p => p !== b.dataset.p), 'Predecessora retirada.'); painel(); },
  'pred-add': b => { const p = b.dataset.p; if (M.depende(T, LIB, p, ui.sel)) return avisar('Essa tarefa já espera por esta. Ligar as duas formaria um laço.'); mudarT(ui.sel, t => t.pred = [...(t.pred || []), p], 'Predecessora ligada.'); painel(); $('pbusca').focus(); },
  's-add': () => { mudarT(ui.sel, t => t.subs.push(['NOVA SUBTAREFA', 30])); ui.foco = null; painel(); const i = $('s-n-' + (T.get(ui.sel).subs.length - 1)); i?.focus(); i?.select(); }, 's-tirar': b => { const j = +b.dataset.j; ui.foco = null; if (T.get(ui.sel).subs.length < 2) return avisar('A tarefa precisa de pelo menos uma subtarefa.'); mudarT(ui.sel, t => t.subs.splice(j, 1), 'Subtarefa retirada.'); painel(); },
  's-sobe': b => mover(+b.dataset.j, -1), 's-desce': b => mover(+b.dataset.j, 1),
  'ne-add': () => { const n = $('ne-nome').value.trim().toUpperCase(), q = +$('ne-n').value; if (!n) return avisar('Escreva o nome da equipe.'); if (E.has(n)) return avisar('Essa equipe já existe.'); const b = baseE.get(n), id = b ? b.doc : 'n' + Date.now().toString(36); gravar([['equipes/' + id, { id: n, n: Math.max(1, q || 1), tipo: 'nova' }]], 'Equipe adicionada.'); $('ne-nome').value = ''; },
  'eq-mais': b => { const k = eqDe(b); salvarEquipe(k, { n: E.get(k).n + 1 }); }, 'eq-menos': b => { const k = eqDe(b); salvarEquipe(k, { n: Math.max(1, E.get(k).n - 1) }); }, 'eq-gente': b => { const k = eqDe(b); ui.eqAberta = ui.eqAberta === k ? null : k; telaEquipes(); }, 'eq-tarefas': b => { ui.f = { equipe: eqDe(b) }; ui.filtros = true; ui.topo = {}; filtros(); aba('gantt'); },
  'eq-retirar': b => { const k = eqDe(b); gravar([[eqPath(k), baseE.has(k) ? { id: k, x: 1 } : null]], 'Equipe retirada.'); },
  'gente-tirar': b => { const k = eqDe(b), g = +b.dataset.g, e = E.get(k), nomes = Array.from({ length: e.n }, (_, i) => e.nomes?.[i] || ''); nomes.splice(g, 1); const l = [];
    for (const t of T.values()) if (t.equipe?.some(q => q.p === k && q.fixo)) { const c = copia(t); for (const q of c.equipe) if (q.p === k && q.fixo) { q.w = q.w.filter(i => i !== g).map(i => i > g ? i - 1 : i); if (!q.w.length) { delete q.w; delete q.fixo; } else if (q.w.length < q.n) q.n = q.w.length; } l.push(['tarefas/' + t.id, c]); }
    const { doc, t, ...r } = e; gravar([[eqPath(k), { ...r, n: e.n - 1, nomes }], ...l], 'Pessoa retirada da equipe.'); },
  volta1: b => gravar([[b.dataset.p, null]], 'Item voltou à versão 1.'), zerar: () => { certeza = true; telaAlteracoes(); }, 'zerar-nao': () => { certeza = false; telaAlteracoes(); }, 'zerar-sim': () => { certeza = false; gravar([...mud.keys()].map(p => [p, null]), 'Tudo voltou à versão 1.'); },
  incluir: b => { const i = +b.dataset.i, f = B.fora[i]; aba('gantt'); novaTarefa({ nome: f.nome || '', area: f.area || 'definir', disc: f.disc || 'M', resp: f.resp, num: f.num, obs: f.por, p: '' }); ui.nova.fora = i; }
};
const eqDe = b => b.closest('[data-e]').dataset.e;
function mover(j, d) { mudarT(ui.sel, t => { const [s] = t.subs.splice(j, 1); t.subs.splice(j + d, 0, s); }); painel(); }

document.addEventListener('click', ev => {
  const n = ev.target.closest('[data-aba]'); if (n) return aba(n.dataset.aba);
  const b = ev.target.closest('[data-a]'), l = ev.target.closest('[data-k]'); if (b) { if (!b.disabled) A[b.dataset.a]?.(b, l?.dataset.k, l?.dataset.t); } else if (l) A.ver(l, l.dataset.k, l.dataset.t);
});
let tb = 0;
document.addEventListener('input', ev => {
  const i = ev.target.id; if (i === 'busca') { clearTimeout(tb); tb = setTimeout(() => { ui.busca = ev.target.value.trim(); $('rolo').scrollTop = 0; desenhar(); }, 160); } if (i === 'pbusca') acharPred();
  if (i.startsWith('n-') && ui.nova) ui.nova[i.slice(2)] = ev.target.value;
});
// Data e hora mudam a cada tecla: espera a pessoa terminar antes de recalcular.
let espera = null; const soltar = () => { if (espera) { const e = espera; espera = null; clearTimeout(e.tempo); mudou(e.alvo); } };
document.addEventListener('change', ev => {
  const e = ev.target; if (!/^(time|datetime-local|date)$/.test(e.type)) return mudou(e);
  if (espera && espera.alvo !== e) soltar(); clearTimeout(espera?.tempo); espera = { alvo: e, tempo: setTimeout(soltar, 900) };
});
document.addEventListener('focusout', soltar);
function mudou(e) {
  if (/^date/.test(e.type) && e.value && !/^202[678]/.test(e.value)) { avisar('Confira o ano da data.'); return; }
  const i = e.id, v = e.value, t = ui.sel && T.get(ui.sel); let m;
  if (i === 'zoom') { const r = $('dir'), c = X0 + (r.scrollLeft + 40) / PX; ui.zoom = v; medir(); r.scrollLeft = ui.sel ? x(R.res.get(ui.sel).s) - 60 : v > 0 && c < M.deIso(CAL.inicio) ? x(M.deIso(CAL.inicio) + 540) : x(c) - 40; return; }
  if (i.startsWith('f-')) { ui.f[i.slice(2)] = v; $('rolo').scrollTop = 0; return desenhar(); }
  if (i === 'lote-eq' && v) { gravar([...ui.marca].map(id => { const c = copia(T.get(id)); c.equipe = [{ p: v, n: Math.max(1, (c.equipe || []).reduce((s, q) => s + q.n, 0)) }]; return ['tarefas/' + id, c]; }), 'Equipe trocada.'); return; }
  if (i === 'lote-resp' && v) { gravar([...ui.marca].map(id => ['tarefas/' + id, { ...T.get(id), resp: v }]), 'Responsável trocado.'); return; }
  if (['n-disc', 'n-modelo', 'n-nome'].includes(i) && ui.nova) { if (i === 'n-disc') ui.nova.modelo = ''; if (i !== 'n-nome') { painel(); $(i).focus(); } return; }
  if ((m = /^c-(\w+)$/.exec(i))) { if (!v) return telaPremissas(); const c = { ...CAL, [m[1]]: v }; if (!M.turno(c).valido || c.fim <= c.inicio) { avisar('Esse horário não fecha: confira entrada, almoço e saída.'); return telaPremissas(); } delete c.t; gravar([['config/cal', c]], 'Datas recalculadas.'); return; }
  if ((m = /^l-(data|prazo)-(.+)$/.exec(i))) { if (!v) return telaPremissas(); const o = {}; for (const l of LIB) o[l.id] = { data: l.data, prazo: l.prazo }; o[m[2]][m[1]] = v; gravar([['config/libs', o]], 'Datas recalculadas.'); return; }
  if (e.dataset.n != null) { salvarEquipe(eqDe(e), { n: Math.min(99, Math.max(1, Math.round(+v) || 1)) }); return; }
  if (e.dataset.g != null) { const k = eqDe(e), nomes = [...(E.get(k).nomes || [])]; for (let j = 0; j < E.get(k).n; j++) nomes[j] = nomes[j] || ''; nomes[e.dataset.g] = v.trim(); salvarEquipe(k, { nomes }); return; }
  if (!t) return;
  if ((m = /^e-(\w+)$/.exec(i))) {
    const k = m[1];
    if (k === 'dur') { const d = lerDur(v); if (!d || d < t.subs.length) { avisar('Duração inválida. Use pelo menos 1 minuto por subtarefa, como 45min ou 1h30.'); e.value = dur(M.duracao(t)); return; } const q = M.dividir(d, t.subs.map(s => ['', Math.max(1, s[1])])); mudarT(t.id, c => c.subs.forEach((s, j) => s[1] = q[j])); e.value = dur(d); return; }
    if (k === 'nome' && !v.trim()) { e.value = t.nome; return; }
    mudarT(t.id, c => { if (k === 'modo') { if (v === 'dia') delete c.modo; else c.modo = v; } else if (v.trim()) c[k] = v.trim(); else if (k === 'resp') c.resp = ''; else delete c[k];
      if (k === 'area' && c.lib) { c.lib = v; $('e-lib').value = v; } if (k === 'disc') { if (v === 'P') { delete c.lib; $('e-lib').value = ''; } else if (!c.lib) { c.lib = c.area; $('e-lib').value = c.area; } } }); return;
  }
  if ((m = /^q-(p|n)-(\d+)$/.exec(i))) { mudarT(t.id, c => { const q = c.equipe[m[2]]; if (m[1] === 'p') q.p = v; else q.n = Math.max(1, Math.round(+v) || 1); delete q.w; delete q.fixo; }); painel(); $(i)?.focus(); return; }
  if ((m = /^g-(\d+)-(\d+)$/.exec(i))) { mudarT(t.id, c => { const q = c.equipe[m[1]], w = new Set(q.fixo ? q.w : []); e.checked ? w.add(+m[2]) : w.delete(+m[2]); if (w.size) { q.w = [...w].sort((a, b) => a - b); q.fixo = 1; q.n = w.size; } else { delete q.w; delete q.fixo; } $('q-n-' + m[1]).value = q.n; }); return; }
  if ((m = /^s-(n|m)-(\d+)$/.exec(i))) { const j = +m[2]; if (m[1] === 'n') { if (!v.trim()) { e.value = t.subs[j][0]; return; } mudarT(t.id, c => c.subs[j][0] = v.trim()); } else { const d = lerDur(v); if (!d) { avisar('Duração inválida. Use, por exemplo, 45min ou 1h30.'); e.value = dur(t.subs[j][1]); return; } mudarT(t.id, c => c.subs[j][1] = d); e.value = dur(d); } }
}
document.addEventListener('keydown', e => {
  const campo = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
  if ((e.ctrlKey || e.metaKey) && !campo && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? A.refazer() : A.desfazer(); } else if ((e.ctrlKey || e.metaKey) && !campo && e.key.toLowerCase() === 'y') { e.preventDefault(); A.refazer(); }
  else if (e.key === 'Escape' && (ui.sel || ui.nova)) A.fechar();
});
let quadro = 0; $('rolo').addEventListener('scroll', () => { cancelAnimationFrame(quadro); quadro = requestAnimationFrame(rolar); }, { passive: true });
const casar = (a, ...o) => $(a).addEventListener('scroll', () => o.forEach(i => { if (Math.abs($(i).scrollLeft - $(a).scrollLeft) > 1) $(i).scrollLeft = $(a).scrollLeft; }), { passive: true }); casar('dir', 'cabt', 'hs'); casar('hs', 'dir', 'cabt');
$('dir').addEventListener('wheel', e => { if (e.shiftKey && !e.deltaX) { $('dir').scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
let larg = 0; new ResizeObserver(() => { const w = $('main').clientWidth; if (R && w !== larg) { larg = w; medir(); } else if (R) { alt = -1; rolar(); } }).observe($('main'));

// ---------- abertura ----------
async function baixarJson(u, soma) { const e = $('dados-' + u.split('.')[0]); if (e) return JSON.parse(e.textContent); // versão em arquivo único
  const r = await fetch(u + (window.GANTT_VERSAO ? '?v=' + GANTT_VERSAO : '')); if (!r.ok) throw new Error(u); const l = r.body.getReader(), p = []; for (;;) { const { done, value } = await l.read(); if (done) break; p.push(value); soma(value.length); } return JSON.parse(await new Blob(p).text()); }
async function iniciar(est) {
  try {
    let n = 0; const TOTAL = 565000, soma = k => { n += k; $('prog').value = Math.min(1, n / TOTAL); }; const [t, b] = await Promise.all([baixarJson('tarefas.json', soma), baixarJson('base.json', soma)]);
    t.forEach((x, i) => { baseT.set(x.id, x); ordemBase.set(x.id, i); }); b.forEach(({ t: tipo, ...x }) => { if (tipo === 'cal') B.cal = x; else B[tipo].push(x); }); B.equipe.forEach((e, i) => baseE.set(e.id, { ...e, doc: 'e' + i }));
  } catch { $('carregando').innerHTML = '<p>Não foi possível abrir os dados. Recarregue a página.</p>'; return; }
  if (est?.ui) { Object.assign(ui, est.ui, { marca: null }); $('busca').value = ui.busca; $('zoom').value = ui.zoom; } else { try { ui.zoom = localStorage.getItem('gantt-zoom') || 150; } catch { ui.zoom = 150; } $('zoom').value = ui.zoom; }
  remontar(); $('carregando').remove(); filtros(); aba(ui.aba); if (!est?.ui && ui.zoom > 0) $('dir').scrollLeft = x(M.deIso(CAL.inicio) + 300);
  ligarBanco(); try { baixar = window.claude?.use ? await window.claude.use('downloads') : null; } catch {} if (!window.claude) baixar = { save: async ({ filename, data }) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data])); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } };
  if (baixar) { $('excel').hidden = false; if (ui.aba === 'alteracoes') telaAlteracoes(); }
}
$('zoom').addEventListener('change', () => { try { localStorage.setItem('gantt-zoom', $('zoom').value); } catch {} });
window.claude?.hot?.snapshot(() => ({ ui: { ...ui, marca: null } }));
window.claude?.hot?.ready ? window.claude.hot.ready(iniciar) : iniciar(window.claude?.hot?.data ?? {});
}
