// HISTÓRICO DE ATIVIDADES (só professora)
// Consulta a view vw_historico (partidas + aluno + turma + jogo). O banco só entrega
// essas linhas para administradores (RLS); os filtros abaixo só reduzem a lista.
import { supabase } from './supabase.js';
import { exigirAcesso, sair } from './auth.js';
import { formatarDuracao, mostrarMensagem, esconderMensagem } from './interface.js';
import { baixarCsv, hhmmss, dataHoje } from './csv.js';

await exigirAcesso(['admin'], '../');
document.getElementById('btnSair').addEventListener('click', sair);

const el = (id) => document.getElementById(id);
const POR_PAGINA = 25;
const SITUACAO = { ativa: 'Jogando agora', finalizada: 'Finalizada', expirada: 'Encerrada (sem sinal)' };
let pagina = 0;

function preencher(select, rotulo, itens, textoDe) {
  select.innerHTML = '';
  const v = document.createElement('option'); v.value = ''; v.textContent = rotulo; select.appendChild(v);
  itens.forEach((i) => { const o = document.createElement('option'); o.value = i.id; o.textContent = textoDe(i); select.appendChild(o); });
}

async function prepararFiltros() {
  const [alunos, turmas, jogos] = await Promise.all([
    supabase.rpc('admin_listar_alunos'),
    supabase.from('classes').select('id, nome').order('nome'),
    supabase.from('games').select('id, nome').order('nome'),
  ]);
  preencher(el('fAluno'), 'Todos os alunos', alunos.data || [], (a) => `${a.nome} (@${a.nome_usuario})`);
  preencher(el('fTurma'), 'Todas as turmas', turmas.data || [], (t) => t.nome);
  preencher(el('fJogo'), 'Todos os jogos', jogos.data || [], (j) => j.nome);
  // Vindo de Alunos ou dos Relatórios (clique nos gráficos)
  const params = new URLSearchParams(location.search);
  if (params.get('aluno')) el('fAluno').value = params.get('aluno');
  if (params.get('jogo')) el('fJogo').value = params.get('jogo');
}

// Monta a consulta com os filtros atuais (usada na tela e na exportação)
function montarConsulta(colunas, comContagem) {
  let consulta = supabase.from('vw_historico')
    .select(colunas, comContagem ? { count: 'exact' } : undefined)
    .order('started_at', { ascending: false }).order('id');
  if (el('fAluno').value) consulta = consulta.eq('user_id', el('fAluno').value);
  if (el('fTurma').value) consulta = consulta.eq('turma_id', el('fTurma').value);
  if (el('fJogo').value) consulta = consulta.eq('game_id', el('fJogo').value);
  if (el('fDe').value) consulta = consulta.gte('started_at', new Date(el('fDe').value + 'T00:00:00').toISOString());
  if (el('fAte').value) {
    const fim = new Date(el('fAte').value + 'T00:00:00'); fim.setDate(fim.getDate() + 1); // inclui o dia inteiro
    consulta = consulta.lt('started_at', fim.toISOString());
  }
  return consulta;
}

async function buscar() {
  esconderMensagem(el('mensagem'));
  const { data, error, count } = await montarConsulta('aluno, turma, jogo, started_at, duracao_segundos, status', true)
    .range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1);
  if (error) return mostrarMensagem(el('mensagem'), 'Não foi possível carregar o histórico: ' + error.message);

  const total = count || 0;
  const corpo = el('corpo'); corpo.innerHTML = '';
  if (!data.length) { const td = corpo.insertRow().insertCell(); td.colSpan = 7; td.textContent = 'Nenhuma partida encontrada com esses filtros.'; }
  data.forEach((p) => {
    const inicio = new Date(p.started_at);
    const tr = corpo.insertRow();
    tr.insertCell().textContent = p.aluno;
    tr.insertCell().textContent = p.turma || '—';
    tr.insertCell().textContent = p.jogo;
    tr.insertCell().textContent = inicio.toLocaleDateString('pt-BR');
    tr.insertCell().textContent = inicio.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    tr.insertCell().textContent = formatarDuracao(p.duracao_segundos);
    const et = document.createElement('span'); et.className = 'etiqueta ' + (p.status === 'expirada' ? 'off' : 'on'); et.textContent = SITUACAO[p.status] || p.status;
    tr.insertCell().appendChild(et);
  });
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  el('resumo').textContent = `${total} partida(s) encontrada(s) · página ${pagina + 1} de ${paginas}`;
  el('btnAnterior').disabled = pagina === 0;
  el('btnProxima').disabled = pagina + 1 >= paginas;
}

// Exporta TODAS as partidas dos filtros atuais (em blocos de 1000, no máximo 50 mil linhas).
async function exportar() {
  const botao = el('btnCsv'); botao.disabled = true; botao.textContent = 'Preparando…';
  try {
    const linhas = [];
    for (let inicio = 0; inicio < 50000; inicio += 1000) {
      const { data, error } = await montarConsulta('aluno, nome_usuario, turma, jogo, categoria, started_at, ended_at, duracao_segundos, status', false)
        .range(inicio, inicio + 999);
      if (error) throw error;
      linhas.push(...data);
      if (data.length < 1000) break;
    }
    if (!linhas.length) { mostrarMensagem(el('mensagem'), 'Não há partidas para exportar com esses filtros.'); return; }
    const hora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }) : '');
    baixarCsv(`historico-partidas-${dataHoje()}.csv`,
      ['Aluno', 'Usuário', 'Turma', 'Jogo', 'Categoria', 'Início', 'Fim', 'Duração (segundos)', 'Duração (hh:mm:ss)', 'Situação'],
      linhas.map((p) => [p.aluno, p.nome_usuario, p.turma || '', p.jogo, p.categoria, hora(p.started_at), hora(p.ended_at),
        p.duracao_segundos, hhmmss(p.duracao_segundos), SITUACAO[p.status] || p.status]));
  } catch (e) {
    mostrarMensagem(el('mensagem'), 'Não foi possível exportar: ' + e.message);
  } finally { botao.disabled = false; botao.textContent = 'Exportar CSV'; }
}

el('formFiltros').addEventListener('submit', (e) => { e.preventDefault(); pagina = 0; buscar(); });
el('btnLimpar').addEventListener('click', () => { el('formFiltros').reset(); pagina = 0; buscar(); });
el('btnAnterior').addEventListener('click', () => { pagina--; buscar(); });
el('btnProxima').addEventListener('click', () => { pagina++; buscar(); });
el('btnCsv').addEventListener('click', exportar);

await prepararFiltros();
buscar();
