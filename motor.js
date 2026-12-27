// Motor de cálculo do Gantt: datas, turno, predecessoras e fila das equipes.
// Funciona igual na página e no Node (para testes). Tempo sempre em minutos desde 01/02/2027 00:00.
(function (raiz) {
  const DIA = 1440, EPOCA = Date.UTC(2027, 1, 1);

  const deIso = s => { const m = /^(\d+)-(\d+)-(\d+)T(\d+):(\d+)/.exec(s); return (Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5]) - EPOCA) / 60000; };
  const paraIso = t => new Date(EPOCA + t * 60000).toISOString().slice(0, 16);
  const hm = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

  // Turno: converte entre o relógio e o eixo de minutos úteis (só conta hora trabalhada).
  function turno(cal) {
    const e = hm(cal.entrada), s = hm(cal.saida), a = hm(cal.almoco), v = hm(cal.volta);
    const manha = a - e, util = s - e - (v - a);
    return {
      util, valido: manha >= 0 && v >= a && s >= v && util > 0,
      paraUtil(t, teto) { // teto: arredonda para o próximo minuto útil livre
        const d = Math.floor(t / DIA), m = Math.min(Math.max(t - d * DIA, e), s);
        return d * util + (m <= a ? m - e : m < v ? manha : m - e - (v - a));
      },
      paraRelogio(w, fim) {
        const d = fim ? Math.floor((w - 1) / util) : Math.floor(w / util), m = w - d * util;
        return d * DIA + e + m + ((fim ? m > manha : m >= manha) ? v - a : 0);
      }
    };
  }

  const duracao = t => t.subs.reduce((s, x) => s + x[1], 0);

  // tarefas: Map id -> tarefa; equipes: Map id -> {n}; nBase: Map id -> n original
  function calcular({ tarefas, libs, equipes, nBase, cal }) {
    const tz = turno(cal), res = new Map(), ocup = new Map(), estado = new Map();
    const ciclo = new Set(), porLib = new Map(libs.map(l => [l.id, l]));
    const fila = x => { let v = ocup.get(x); if (!v) ocup.set(x, v = []); return v; };

    function fimDe(id) { const t = tarefas.get(id); if (!t) return -Infinity; colocar(t); const r = res.get(id); return r ? r.f : -Infinity; }
    const libIni = new Map();
    function liberacao(id) {
      if (libIni.has(id)) return libIni.get(id);
      const l = porLib.get(id); if (!l) return -Infinity;
      libIni.set(id, deIso(l.data)); // evita laço enquanto calcula
      const v = Math.max(deIso(l.data), ...(l.pred || []).map(fimDe)); libIni.set(id, v); return v;
    }

    function colocar(t) {
      const st = estado.get(t.id);
      if (st === 2) return; if (st === 1) { ciclo.add(t.id); return; }
      estado.set(t.id, 1);
      const dia = t.modo !== '24h', dur = duracao(t);
      let min = t.desde ? deIso(t.desde) : -Infinity;
      if (t.lib) min = Math.max(min, liberacao(t.lib));
      for (const p of t.pred || []) min = Math.max(min, fimDe(p));
      if (min === -Infinity) min = deIso(cal.inicio);
      const ini = dia ? tz.paraUtil(min) : min;
      const lim = dia ? x => tz.paraUtil(x) : x => x;

      // Quem pode fazer: nomes fixos ou qualquer um livre da equipe.
      const pedidos = (t.equipe || []).filter(e => e.n > 0).map(e => {
        const cap = (equipes.get(e.p) || { n: 0 }).n;
        const fixo = e.w && e.w.length === e.n && e.w.every(i => i < cap) && (e.fixo || t.modo === '24h' || t.disc === 'P' || (nBase.get(e.p) === cap && t.q != null));
        const ids = fixo ? e.w : Array.from({ length: Math.max(cap, 0) }, (_, i) => i);
        return { p: e.p, n: Math.min(e.n, ids.length), falta: Math.max(0, e.n - ids.length), ids, fixo };
      });
      let inicio = ini;
      const livres = [];
      if (pedidos.length && dur > 0) {
        const listas = pedidos.map(p => p.ids.map(i => fila(p.p + '|' + i).map(o => [lim(o.s), lim(o.f), o])));
        if (t.q != null && pedidos.every(p => p.fixo)) { // fila original: entra depois do último serviço de cada pessoa
          for (const l of listas) for (const o of l) for (const x of o) inicio = Math.max(inicio, x[1]);
          pedidos.forEach((p, k) => livres[k] = p.ids);
        } else { // procura a primeira janela em que há gente suficiente
          const cand = [ini]; for (const l of listas) for (const o of l) for (const x of o) if (x[1] > ini) cand.push(x[1]);
          cand.sort((a, b) => a - b);
          for (const c of cand) {
            let ok = true;
            for (let k = 0; k < pedidos.length && ok; k++) {
              const bons = [];
              listas[k].forEach((o, j) => {
                let ult = -1e9; for (const x of o) { if (x[0] < c + dur && x[1] > c) return; if (x[1] <= c && x[1] > ult) ult = x[1]; }
                bons.push([ult, pedidos[k].ids[j]]);
              });
              if (bons.length < pedidos[k].n) ok = false;
              else livres[k] = bons.sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, pedidos[k].n).map(x => x[1]).sort((a, b) => a - b);
            }
            if (ok) { inicio = c; break; }
          }
        }
      } else pedidos.forEach((p, k) => livres[k] = []);

      const s = dia ? tz.paraRelogio(inicio) : inicio, f = dur ? (dia ? tz.paraRelogio(inicio + dur, true) : inicio + dur) : s;
      const r = { s, f, w: inicio, dia, dur, gente: [], filaDe: new Set(), falta: [] };
      pedidos.forEach((p, k) => {
        if (p.falta) r.falta.push([p.p, p.falta]);
        for (const i of livres[k]) {
          const o = fila(p.p + '|' + i); let ant = null;
          if (dur) { for (const x of o) if (x.f <= s && (!ant || x.f > ant.f)) ant = x; o.push({ s, f, id: t.id }); }
          if (ant) r.filaDe.add(ant.id); r.gente.push([p.p, i]);
        }
      });
      const l = t.lib && porLib.get(t.lib); r.prazo = l ? deIso(l.prazo) : null; r.atrasa = r.prazo != null && f > r.prazo;
      res.set(t.id, r); estado.set(t.id, 2);
    }

    const ordem = [...tarefas.values()].sort((a, b) => (a.disc === 'P' ? 0 : 1) - (b.disc === 'P' ? 0 : 1) || (a.q ?? 1e9) - (b.q ?? 1e9));
    ordem.forEach(colocar);
    // sobreposição de pessoa: só pode acontecer com data travada por nome fixo
    const conflito = new Map();
    for (const [k, l] of ocup) { l.sort((a, b) => a.s - b.s); for (let i = 1; i < l.length; i++) if (l[i].s < l[i - 1].f) { for (const [a, b] of [[l[i].id, l[i - 1].id], [l[i - 1].id, l[i].id]]) conflito.set(a, [...(conflito.get(a) || []), [k, b]]); } }
    return { res, ocup, ciclo, conflito, tz, liberacao };
  }

  // Datas de uma subtarefa a partir do deslocamento dentro da tarefa.
  function datasSub(r, tz, de, min) {
    return r.dia ? [tz.paraRelogio(r.w + de), tz.paraRelogio(r.w + de + min, min > 0)] : [r.w + de, r.w + de + min];
  }

  // A tarefa "de" depende, direta ou indiretamente, de "alvo"?
  function depende(tarefas, libs, de, alvo) {
    const visto = new Set(), pilha = [de], pl = new Map(libs.map(l => [l.id, l]));
    while (pilha.length) {
      const id = pilha.pop(); if (id === alvo) return true; if (visto.has(id)) continue; visto.add(id);
      const t = tarefas.get(id); if (t) pilha.push(...(t.pred || []), ...((t.lib && pl.get(t.lib)?.pred) || []));
    }
    return false;
  }

  // Divide a duração total pelos pesos do modelo, com limite nas etapas de preparo e limpeza.
  function dividir(total, modelo) {
    const u = total >= 60 && total % 5 === 0 ? 5 : 1, n = Math.floor(total / u);
    if (n < modelo.length) return modelo.map(() => 1);
    const soma = modelo.reduce((s, x) => s + x[1], 0), q = modelo.map(x => Math.max(1, Math.floor(n * x[1] / soma)));
    while (q.reduce((a, b) => a + b, 0) > n) q[q.indexOf(Math.max(...q))]--;
    const teto = { 'COLHER ASS': 30, 'SEPARAR FE': 60, 'LIMPAR A Á': 60 };
    modelo.forEach((x, i) => { const c = teto[x[0].slice(0, 10)]; if (c && q[i] * u > c) q[i] = c / u; });
    const g = modelo.reduce((b, x, i) => x[1] > modelo[b][1] ? i : b, 0);
    q[g] += n - q.reduce((a, b) => a + b, 0);
    return q.map(x => x * u);
  }

  raiz.Motor = { deIso, paraIso, turno, duracao, calcular, datasSub, depende, dividir, EPOCA, DIA };
})(typeof globalThis !== 'undefined' ? globalThis : window);
