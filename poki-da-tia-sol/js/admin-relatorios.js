// =====================================================================
// RELATÓRIOS (só professora)
// Os números vêm da função admin_relatorio() do banco, que soma tudo no servidor
// e só responde para administradores. Aqui só desenhamos gráficos, tabelas e CSV.
// =====================================================================
import { supabase } from './supabase.js';
import { exigirAcesso, sair } from './auth.js';
import { formatarDuracao, mostrarMensagem, esconderMensagem } from './interface.js';
import { baixarCsv, hhmmss, dataHoje } from './csv.js';

await exigirAcesso(['admin'], '../');
document.getElementById('btnSair').addEventListener('click', sair);

const el = (id) => document.getElementById(id);
const CORES = ['#6b21a8', '#f43f85', '#fbbf24', '#84cc16', '#38bdf8', '#f97316', '#a78bfa', '#14b8a6', '#ef4444', '#64748b'];
const graficos = {};
let dados = null;

// ---------- filtros ----------
function periodo() {
  const tipo = el('fPeriodo').value;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const amanha = new Date(hoje); amanha.setDate(amanha.getDate() + 1);
  let de = null, ate = null;
  if (['7', '30', '90'].includes(tipo)) { de = new Date(hoje); de.setDate(de.getDate() - (Number(tipo) - 1)); ate = amanha; }
  else if (tipo === 'mes') { de = new Date(hoje.getFullYear(), hoje.getMonth(), 1); ate = amanha; }
  else if (tipo === 'custom') {
    if (el('fDe').value) de = new Date(el('fDe').value + 'T00:00:00');
    if (el('fAte').value) { ate = new Date(el('fAte').value + 'T00:00:00'); ate.setDate(ate.getDate() + 1); }
  }
  return { de, ate };
}

function preencher(select, rotulo, itens, textoDe) {
  select.innerHTML = '';
  const v = document.createElement('option'); v.value = ''; v.textContent = rotulo; select.appendChild(v);
  itens.forEach((i) => { const o = document.createElement('option'); o.value = i.id; o.textContent = textoDe(i); select.appendChild(o); });
}

let todosAlunos = [];
async function prepararFiltros() {
  const [alunos, turmas, jogos] = await Promise.all([
    supabase.rpc('admin_listar_alunos'),
    supabase.from('classes').select('id, nome').order('nome'),
    supabase.from('games').select('id, nome').order('nome'),
  ]);
  todosAlunos = alunos.data || [];
  preencher(el('fAluno'), 'Todos os alunos', todosAlunos, (a) => `${a.nome} (@${a.nome_usuario})`);
  preencher(el('fTurma'), 'Todas as turmas', turmas.data || [], (t) => t.nome);
  preencher(el('fJogo'), 'Todos os jogos', jogos.data || [], (j) => j.nome);
}

el('fPeriodo').addEventListener('change', () => {
  const custom = el('fPeriodo').value === 'custom';
  el('blocoDe').hidden = !custom; el('blocoAte').hidden = !custom;
});

// ---------- gráficos ----------
function desenhar(id, config) {
  if (typeof Chart === 'undefined') return;
  if (graficos[id]) graficos[id].destroy();
  graficos[id] = new Chart(el(id), config);
}

const minutos = (seg) => Math.round((seg / 60) * 10) / 10;
const dataBR = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// Inclui os dias sem atividade (valor 0) para a linha do tempo ficar completa.
function completarDias(porDia, de, ate) {
  const mapa = new Map(porDia.map((d) => [d.dia, d]));
  if (!porDia.length) return [];
  const fmt = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)), 12);
  const inicio = de ? new Date(de.getFullYear(), de.getMonth(), de.getDate(), 12) : parse(porDia[0].dia);
  const fim = ate ? new Date(ate.getFullYear(), ate.getMonth(), ate.getDate() - 1, 12) : parse(porDia[porDia.length - 1].dia);
  const saida = [];
  for (let d = new Date(inicio), n = 0; d <= fim && n < 366; d.setDate(d.getDate() + 1), n++) {
    const chave = fmt(d);
    saida.push(mapa.get(chave) || { dia: chave, partidas: 0, tempo_segundos: 0, alunos: 0 });
  }
  return saida;
}

function desenharGraficos(d, de, ate) {
  const dias = completarDias(d.por_dia, de, ate);
  desenhar('grafDia', {
    data: {
      labels: dias.map((x) => dataBR(x.dia)),
      datasets: [
        { type: 'bar', label: 'Minutos jogados', data: dias.map((x) => minutos(x.tempo_segundos)), backgroundColor: '#8b5cf6', yAxisID: 'y' },
        { type: 'line', label: 'Partidas', data: dias.map((x) => x.partidas), borderColor: '#f43f85', backgroundColor: '#f43f85', tension: .25, yAxisID: 'y1' },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      scales: {
        y: { beginAtZero: true, title: { display: true, text: 'Minutos' } },
        y1: { beginAtZero: true, position: 'right', grid: { drawOnChartArea: false }, title: { display: true, text: 'Partidas' }, ticks: { precision: 0 } },
      },
    },
  });

  const top = d.por_aluno.slice(0, 10);
  desenhar('grafAlunos', {
    type: 'bar',
    data: { labels: top.map((a) => a.aluno), datasets: [{ label: 'Minutos jogados', data: top.map((a) => minutos(a.tempo_segundos)), backgroundColor: '#6b21a8' }] },
    options: {
      indexAxis: 'y', responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false },
        tooltip: { callbacks: { afterLabel: (c) => `${top[c.dataIndex].partidas} partida(s)` } } },
      onClick: (_e, itens) => { if (itens.length) location.href = 'historico.html?aluno=' + encodeURIComponent(top[itens[0].index].user_id); },
      onHover: (e, itens) => { e.native.target.style.cursor = itens.length ? 'pointer' : 'default'; },
    },
  });

  const jogos = d.por_jogo;
  desenhar('grafJogos', {
    type: 'doughnut',
    data: { labels: jogos.map((j) => j.jogo), datasets: [{ data: jogos.map((j) => j.partidas), backgroundColor: jogos.map((_, i) => CORES[i % CORES.length]) }] },
    options: {
      responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' },
        tooltip: { callbacks: { label: (c) => `${c.label}: ${c.raw} partida(s)`, afterLabel: (c) => `Tempo: ${formatarDuracao(jogos[c.dataIndex].tempo_segundos)}` } } },
      onClick: (_e, itens) => { if (itens.length) location.href = 'historico.html?jogo=' + encodeURIComponent(jogos[itens[0].index].game_id); },
    },
  });

  desenhar('grafTurmas', {
    type: 'bar',
    data: { labels: d.por_turma.map((t) => t.turma), datasets: [{ label: 'Minutos jogados', data: d.por_turma.map((t) => minutos(t.tempo_segundos)), backgroundColor: '#84cc16' }] },
    options: {
      responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false },
        tooltip: { callbacks: { afterLabel: (c) => `${d.por_turma[c.dataIndex].partidas} partida(s), ${d.por_turma[c.dataIndex].alunos} aluno(s)` } } },
      scales: { y: { beginAtZero: true } },
    },
  });
}

// ---------- tabelas ----------
function limpar(corpo) { corpo.innerHTML = ''; }
function vazio(corpo, colunas) { const td = corpo.insertRow().insertCell(); td.colSpan = colunas; td.textContent = 'Sem dados para os filtros escolhidos.'; }

function desenharTabelas(d) {
  const ta = el('tabAluno'); limpar(ta);
  if (!d.por_aluno.length) vazio(ta, 5);
  d.por_aluno.forEach((a) => {
    const tr = ta.insertRow();
    tr.insertCell().textContent = a.aluno;
    tr.insertCell().textContent = a.turma;
    tr.insertCell().textContent = a.partidas;
    tr.insertCell().textContent = formatarDuracao(a.tempo_segundos);
    tr.insertCell().textContent = formatarDuracao(Math.round(a.tempo_segundos / a.partidas));
  });
  const tj = el('tabJogo'); limpar(tj);
  if (!d.por_jogo.length) vazio(tj, 5);
  d.por_jogo.forEach((j) => {
    const tr = tj.insertRow();
    tr.insertCell().textContent = j.jogo;
    tr.insertCell().textContent = j.categoria;
    tr.insertCell().textContent = j.partidas;
    tr.insertCell().textContent = j.alunos;
    tr.insertCell().textContent = formatarDuracao(j.tempo_segundos);
  });
}

function desenharSemAtividade(d) {
  const jogaram = new Set(d.por_aluno.map((a) => a.user_id));
  const turma = el('fTurma').value;
  const candidatos = el('fAluno').value ? [] : todosAlunos.filter((a) => a.ativo && (!turma || a.turma_id === turma));
  const faltaram = candidatos.filter((a) => !jogaram.has(a.id));
  const alvo = el('semAtividade');
  if (el('fAluno').value) alvo.textContent = 'Escolha "Todos os alunos" para ver quem não jogou.';
  else if (!faltaram.length) alvo.textContent = 'Todos os alunos ativos jogaram neste período. 🎉';
  else alvo.textContent = faltaram.map((a) => a.nome).join(', ') + '.';
}

// ---------- carregar ----------
async function gerar() {
  esconderMensagem(el('mensagem'));
  const { de, ate } = periodo();
  if (de && ate && de >= ate) return mostrarMensagem(el('mensagem'), 'A data inicial precisa ser anterior à data final.');
  const { data, error } = await supabase.rpc('admin_relatorio', {
    p_de: de ? de.toISOString() : null, p_ate: ate ? ate.toISOString() : null,
    p_turma: el('fTurma').value || null, p_jogo: el('fJogo').value || null, p_aluno: el('fAluno').value || null,
  });
  if (error) return mostrarMensagem(el('mensagem'), 'Não foi possível gerar o relatório: ' + error.message);

  dados = data;
  const t = data.totais;
  el('cPartidas').textContent = t.partidas;
  el('cTempo').textContent = formatarDuracao(Number(t.tempo_segundos));
  el('cAlunos').textContent = t.alunos_ativos;
  el('cJogos').textContent = t.jogos_usados;
  el('cMedia').textContent = t.partidas ? formatarDuracao(Math.round(t.tempo_segundos / t.partidas)) : '–';

  if (typeof Chart === 'undefined') mostrarMensagem(el('avisoGrafico'), 'Os gráficos não carregaram (verifique a internet). As tabelas continuam funcionando.');
  else esconderMensagem(el('avisoGrafico'));
  desenharGraficos(data, de, ate);
  desenharTabelas(data);
  desenharSemAtividade(data);
}

el('formFiltros').addEventListener('submit', (e) => { e.preventDefault(); gerar(); });
el('btnLimpar').addEventListener('click', () => { el('formFiltros').reset(); el('blocoDe').hidden = true; el('blocoAte').hidden = true; gerar(); });

// ---------- CSV ----------
el('csvAluno').addEventListener('click', () => {
  if (!dados?.por_aluno.length) return mostrarMensagem(el('mensagem'), 'Não há dados para exportar.');
  baixarCsv(`relatorio-por-aluno-${dataHoje()}.csv`,
    ['Aluno', 'Usuário', 'Turma', 'Partidas', 'Tempo total (segundos)', 'Tempo total (hh:mm:ss)', 'Média por partida (hh:mm:ss)'],
    dados.por_aluno.map((a) => [a.aluno, a.nome_usuario, a.turma, a.partidas, a.tempo_segundos, hhmmss(a.tempo_segundos), hhmmss(a.tempo_segundos / a.partidas)]));
});
el('csvJogo').addEventListener('click', () => {
  if (!dados?.por_jogo.length) return mostrarMensagem(el('mensagem'), 'Não há dados para exportar.');
  baixarCsv(`relatorio-por-jogo-${dataHoje()}.csv`,
    ['Jogo', 'Categoria', 'Partidas', 'Alunos diferentes', 'Tempo total (segundos)', 'Tempo total (hh:mm:ss)'],
    dados.por_jogo.map((j) => [j.jogo, j.categoria, j.partidas, j.alunos, j.tempo_segundos, hhmmss(j.tempo_segundos)]));
});
el('csvDia').addEventListener('click', () => {
  if (!dados?.por_dia.length) return mostrarMensagem(el('mensagem'), 'Não há dados para exportar.');
  baixarCsv(`relatorio-por-dia-${dataHoje()}.csv`,
    ['Data', 'Partidas', 'Alunos', 'Tempo total (segundos)', 'Tempo total (hh:mm:ss)'],
    dados.por_dia.map((x) => [`${x.dia.slice(8, 10)}/${x.dia.slice(5, 7)}/${x.dia.slice(0, 4)}`, x.partidas, x.alunos, x.tempo_segundos, hhmmss(x.tempo_segundos)]));
});

await prepararFiltros();
gerar();
