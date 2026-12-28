// Aba Semana: resumo para as reuniões. Só aparece para quem entrou com login de editor.
// O conteúdo fica no banco (tabela gantt_semanas) e nunca neste repositório, que é público.
{
const $ = i => document.getElementById(i), V = $('vs'), ABA = document.querySelector('[data-aba=semana]');
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIT = ['Em aberto', 'Em observação', 'Resolvida'];
const br = d => d.slice(8) + '/' + d.slice(5, 7), mais = (d, n) => { const x = new Date(d + 'T00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ano = d => d.slice(0, 4), periodo = d => br(d) + ' a ' + br(mais(d, 6)) + '/' + ano(mais(d, 6));
const tercaDe = d => mais(d, -((new Date(d + 'T00:00Z').getUTCDay() + 5) % 7)); // a semana vai de terça a segunda
const min = m => m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + (m % 60 ? String(m % 60).padStart(2, '0') : '');
const novoItem = { fatos: () => ({ dia: '', nome: '', texto: '', sit: 'Em aberto' }), paradas: () => ({ nome: '', min: 0 }), pend: () => ({ nome: '', texto: '', quem: '', prazo: '' }) };

let on = false, semanas = new Map(), atual = null, rasc = null, erro = '', expirou = () => {}; // rasc: { inicio, d } em edição

async function carregar() {
  try {
    const l = await window.BANCO.semanas(); if (!on) return;
    semanas = new Map(l.map(x => [x.inicio, x.dados])); erro = ''; if (rasc) atual = rasc.inicio; else if (!semanas.has(atual)) atual = [...semanas.keys()].sort().at(-1) || null;
  } catch (e) { if (!on) return; if (e.code === 'sem-login') return expirou(); erro = 'Não foi possível abrir a semana agora.'; }
  mostrar();
}
function mostrar() { V.innerHTML = !on ? '' : `<div class="pag sem">${rasc ? editar(rasc.d) : atual ? ver(semanas.get(atual)) : vazia()}</div>`; }
const vazia = () => erro ? `<p class="verm">${h(erro)}</p><div class="l"><button class="borda" data-w="recarregar">Tentar de novo</button></div>` : '<p>Nenhuma semana registrada ainda.</p><div class="l"><button class="cheio" data-w="nova">Criar a semana</button></div>';

function ver(d) {
  const p = (d.paradas || []).filter(x => x.min > 0).sort((a, b) => b.min - a.min), tot = p.reduce((s, x) => s + x.min, 0), ls = [...semanas.keys()].sort().reverse();
  return `<div class="l nao-imprime">${ls.length > 1 ? `<select data-w-sel aria-label="Escolher a semana">${ls.map(k => `<option value="${k}" ${k === atual ? 'selected' : ''}>${periodo(k)}</option>`).join('')}</select>` : ''}<span class="vao"></span><button data-w="nova">Nova semana</button><button class="borda" data-w="editar">Editar</button><button class="cheio" data-w="imprimir">Imprimir</button></div>
  <div><h2>Semana de ${periodo(atual)}</h2>${d.nota ? `<p class="sub" style="margin-top:8px">${h(d.nota)}</p>` : ''}</div>
  ${d.destaque ? `<p class="chamada">${h(d.destaque)}</p>` : ''}
  ${tot ? `<div><h3>Linha parada: pelo menos ${min(tot)}${d.falhas ? `, em ${d.falhas} falhas registradas` : ''}</h3><div class="par">${p.map(x => `<span>${h(x.nome)}</span><span class="tr"><i style="width:${x.min / p[0].min * 100}%"></i></span><b class="num">${min(x.min)}</b>`).join('')}</div>${d.notaParada ? `<p class="nota">${h(d.notaParada)}</p>` : ''}</div>` : ''}
  ${(d.fatos || []).length ? `<div><h3>O que aconteceu</h3><table><thead><tr><th>Dia</th><th>Ocorrência</th><th>Situação</th></tr></thead><tbody>${d.fatos.map(f => `<tr><td class="num">${h(f.dia)}</td><td><b>${h(f.nome)}</b><br>${h(f.texto)}</td><td class="${f.sit === 'Em aberto' ? 'verm' : ''}">${h(f.sit)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${(d.pend || []).length ? `<div><h3>Para resolver</h3><table class="tp"><thead><tr><th>Pendência</th><th>Responsável</th><th>Prazo</th></tr></thead><tbody>${d.pend.map(f => `<tr><td><b>${h(f.nome)}</b><br>${h(f.texto)}</td><td data-r="Responsável">${h(f.quem) || '<span class="sub">A definir</span>'}</td><td data-r="Prazo" class="num">${h(f.prazo) || '<span class="sub">A definir</span>'}</td></tr>`).join('')}</tbody></table></div>` : ''}`;
}

const cx = (rot, attr, v, tipo) => `<label class="c">${rot}${tipo === 'area' ? `<textarea ${attr} rows="2">${h(v)}</textarea>` : `<input ${attr} ${tipo === 'num' ? 'type="number" min="0" max="10080"' : ''} value="${h(v)}">`}</label>`;
const lista = (d, k, tit, campos) => `<div class="bloco"><h3>${tit}</h3>${(d[k] || []).map((x, i) => `<div class="it" data-l="${k}" data-i="${i}">${campos(x)}<div class="l"><button data-w="sobe" ${i ? '' : 'disabled'}>Subir</button><button data-w="tirar">Retirar</button></div></div>`).join('')}<div class="l"><button class="borda" data-w="mais" data-l="${k}">Adicionar</button></div></div>`;
const editar = d => `<h2>Editar a semana de ${periodo(rasc.inicio)}</h2>
  ${cx('Frase principal', 'data-c="destaque"', d.destaque, 'area')}${cx('Observação sobre os dados', 'data-c="nota"', d.nota, 'area')}
  ${cx('Quantidade de falhas', 'data-c="falhas"', d.falhas, 'num')}
  ${lista(d, 'paradas', 'Linha parada por motivo', x => `<div class="cs c2">${cx('Motivo', 'data-c="nome"', x.nome)}${cx('Minutos', 'data-c="min"', x.min, 'num')}</div>`)}
  ${cx('Observação sobre o tempo parado', 'data-c="notaParada"', d.notaParada, 'area')}
  ${lista(d, 'fatos', 'O que aconteceu', x => `<div class="cs c3">${cx('Dia', 'data-c="dia"', x.dia)}${cx('Ocorrência', 'data-c="nome"', x.nome)}<label class="c">Situação<select data-c="sit">${SIT.map(s => `<option ${s === x.sit ? 'selected' : ''}>${s}</option>`).join('')}</select></label></div>${cx('Descrição', 'data-c="texto"', x.texto, 'area')}`)}
  ${lista(d, 'pend', 'Para resolver', x => `<div class="cs c3">${cx('Pendência', 'data-c="nome"', x.nome)}${cx('Responsável', 'data-c="quem"', x.quem)}${cx('Prazo', 'data-c="prazo"', x.prazo)}</div>${cx('Descrição', 'data-c="texto"', x.texto, 'area')}`)}
  <p class="verm" id="w-erro" role="alert" hidden></p><div class="l salva"><button class="cheio" data-w="salvar">Salvar semana</button><button data-w="cancelar">Cancelar</button></div>`;

const copia = x => JSON.parse(JSON.stringify(x));
const refaz = () => { const t = V.scrollTop; mostrar(); V.scrollTop = t; };
const acoes = {
  recarregar: carregar, imprimir: () => window.print(),
  editar() { rasc = { inicio: atual, d: copia(semanas.get(atual)) }; mostrar(); V.scrollTop = 0; },
  nova() { // continua da última: o que ficou para resolver passa para a semana nova
    const u = [...semanas.keys()].sort().at(-1), hoje = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    rasc = { inicio: u ? mais(u, 7) : tercaDe(hoje), d: { destaque: '', nota: '', falhas: '', paradas: [], notaParada: '', fatos: [novoItem.fatos()], pend: u ? copia(semanas.get(u).pend || []) : [] } }; mostrar(); V.scrollTop = 0;
  },
  mais(b) { (rasc.d[b.dataset.l] ||= []).push(novoItem[b.dataset.l]()); refaz(); [...V.querySelectorAll(`.it[data-l=${b.dataset.l}]`)].at(-1)?.querySelector('input')?.focus(); },
  tirar(b) { const x = b.closest('.it'); rasc.d[x.dataset.l].splice(+x.dataset.i, 1); refaz(); },
  sobe(b) { const x = b.closest('.it'), l = rasc.d[x.dataset.l], i = +x.dataset.i; [l[i - 1], l[i]] = [l[i], l[i - 1]]; refaz(); },
  cancelar() { rasc = null; mostrar(); V.scrollTop = 0; },
  async salvar(b) {
    const { inicio, d } = rasc, s = copia(d); for (const k of ['paradas', 'fatos', 'pend']) s[k] = (s[k] || []).filter(x => x.nome.trim() || x.texto?.trim()); b.disabled = true;
    try { await window.BANCO.salvarSemana(inicio, s); semanas.set(inicio, s); rasc = null; atual = inicio; mostrar(); V.scrollTop = 0; }
    catch (e) { if (e.code === 'sem-login') return expirou(); b.disabled = false; const p = $('w-erro'); if (p) { p.hidden = false; p.textContent = 'A semana não foi salva. Confira a conexão e tente de novo.'; } }
  }
};
V.addEventListener('click', ev => { const b = ev.target.closest('[data-w]'); if (b && !b.disabled) acoes[b.dataset.w](b); });
V.addEventListener('change', ev => { if ('wSel' in ev.target.dataset) { atual = ev.target.value; mostrar(); } });
V.addEventListener('input', ev => {
  const c = ev.target.dataset.c; if (!c || !rasc) return; const x = ev.target.closest('.it'), o = x ? rasc.d[x.dataset.l][+x.dataset.i] : rasc.d;
  o[c] = ev.target.type === 'number' ? Math.max(0, Math.round(+ev.target.value) || 0) : ev.target.value;
});

window.SEMANA = {
  // Sem login a aba some e o conteúdo sai da memória. O rascunho fica para o caso de o login vencer no meio da edição.
  modo(e, aoExpirar) { expirou = aoExpirar; ABA.hidden = !e; if (e === on) return; on = e; if (e) { V.innerHTML = '<div class="pag"><p>Abrindo a semana</p></div>'; carregar(); } else { semanas = new Map(); atual = null; erro = ''; mostrar(); } },
  esquecer() { rasc = null; }
};
}
