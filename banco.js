// Liga o Gantt ao Supabase: todo mundo lê, só quem tem login de editor altera.
{
const C = window.GANTT_BANCO, CHAVE = 'gantt-sessao', T = '/rest/v1/gantt_itens';
const erro = (code, message) => Object.assign(new Error(message || code), { code });
let ses = null; const ler = () => { try { ses = JSON.parse(localStorage.getItem(CHAVE)); } catch { ses = null; } return ses; };
const guardar = s => { ses = s; try { s ? localStorage.setItem(CHAVE, JSON.stringify(s)) : localStorage.removeItem(CHAVE); } catch {} };

async function pedir(caminho, op = {}, token) {
  let r; const abortar = new AbortController(), t = setTimeout(() => abortar.abort(), 20000);
  try { r = await fetch(C.url + caminho, { ...op, signal: abortar.signal, cache: 'no-store', headers: { apikey: C.chave, ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json', ...op.headers } }); }
  catch { throw erro('unavailable'); } finally { clearTimeout(t); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw erro(r.status >= 500 || r.status === 429 ? 'unavailable' : r.status === 401 ? 'sem-login' : 'recusado', j?.msg || j?.message || j?.error_description);
  return j;
}
const deToken = j => ({ a: j.access_token, r: j.refresh_token, ate: Date.now() + (j.expires_in || 3600) * 1000 });
let renovando = null;
async function token(forcar) {
  ler(); if (!ses) throw erro('sem-login'); if (!forcar && ses.ate - Date.now() > 60000) return ses.a;
  renovando ??= pedir('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: ses.r }) })
    .then(j => guardar(deToken(j)), e => { if (e.code !== 'unavailable') { guardar(null); throw erro('sem-login'); } throw e; }).finally(() => { renovando = null; });
  await renovando; return ses.a;
}
async function comLogin(caminho, op) {
  try { return await pedir(caminho, op, await token()); } catch (e) { if (e.code !== 'sem-login' || !ler()) throw e; return pedir(caminho, op, await token(true)); }
}

const itens = new Map(), ouv = []; let ultimo = '', completo = false;
const aplicar = l => { const cols = new Set(); for (const x of l) { if (x.atualizado_em > ultimo) ultimo = x.atualizado_em; if ((itens.get(x.caminho)?.atualizado_em || '') >= x.atualizado_em) continue; itens.set(x.caminho, x); cols.add(x.caminho.split('/')[0]); } return cols; };
const avisar = cols => { for (const [c, f] of ouv) if (!cols || cols.has(c)) f({ metadata: { fromCache: false }, docs: [...itens.values()].filter(x => x.dados && x.caminho.startsWith(c + '/')).map(x => ({ id: x.caminho.slice(c.length + 1), data: () => x.dados })) }); };
async function buscar() {
  // Relê uma pequena janela para não perder gravações simultâneas; o que já é conhecido é ignorado.
  const desde = completo ? '&atualizado_em=gt.' + encodeURIComponent(new Date(Date.parse(ultimo || 0) - 15000).toISOString()) : ''; let l = [];
  for (let de = 0; ; de += 1000) { const p = await pedir(`${T}?select=caminho,dados,atualizado_em&order=caminho&limit=1000&offset=${de}${desde}`); l = l.concat(p); if (p.length < 1000) break; }
  const cols = aplicar(l), primeira = !completo; completo = true; avisar(primeira ? null : cols);
}
const salvar = async (caminho, dados) => aplicar(await comLogin(T + '?on_conflict=caminho', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify([{ caminho, dados }]) }));

window.BANCO = {
  collection: c => ({ onSnapshot: f => ouv.push([c, f]) }),
  doc: p => ({ set: d => salvar(p, d), delete: () => salvar(p, null) }),
  async iniciar(estado) {
    let falhou = false, ocupado = false;
    const passo = async () => { if (ocupado) return; ocupado = true; try { await buscar(); if (falhou) { falhou = false; estado(true); } } catch { if (!falhou) { falhou = true; estado(false); } } finally { ocupado = false; } };
    await passo(); setInterval(() => { if (!document.hidden) passo(); }, 20000); document.addEventListener('visibilitychange', () => { if (!document.hidden) passo(); });
  },
  // Semanas das reuniões: a leitura também exige login de editor.
  semanas: () => comLogin('/rest/v1/gantt_semanas?select=inicio,dados&order=inicio.desc&limit=60'),
  salvarSemana: (inicio, dados) => comLogin('/rest/v1/gantt_semanas?on_conflict=inicio', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{ inicio, dados }]) }),
  // true: editor; false: sem login; lança 'unavailable' quando não há conexão
  async editor() { if (!ler()) return false; try { return await comLogin('/rest/v1/rpc/gantt_sou_editor', { method: 'POST', body: '{}' }) === true; } catch (e) { if (e.code === 'unavailable') throw e; return false; } },
  // O Supabase identifica por e-mail; aqui a pessoa usa só o código, e o endereço interno não recebe mensagens.
  async entrar(codigo, senha) { guardar(deToken(await pedir('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: codigo + '@gantt.invalid', password: senha }) }))); if (!await this.editor()) { guardar(null); throw erro('nao-editor'); } },
  trocarSenha: nova => comLogin('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: nova }) }),
  sair() { const s = ses; guardar(null); if (s) pedir('/auth/v1/logout?scope=local', { method: 'POST' }, s.a).catch(() => {}); }
};
}
