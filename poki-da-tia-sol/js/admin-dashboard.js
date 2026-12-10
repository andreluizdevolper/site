// PAINEL INICIAL DA PROFESSORA: números gerais, últimas partidas e retenção de dados.
// Dados REAIS: admin_resumo() e a view vw_historico só respondem para administradores
// (função com checagem no servidor + policies RLS).
import { supabase } from './supabase.js';
import { exigirAcesso, sair } from './auth.js';
import { formatarDuracao, mostrarMensagem, esconderMensagem } from './interface.js';

const contexto = await exigirAcesso(['admin'], '../'); // aluno que chegar aqui é redirecionado
const el = (id) => document.getElementById(id);
el('saudacao').textContent = `Olá, ${contexto.perfil.nome}!`;
el('btnSair').addEventListener('click', sair);

const SITUACAO = { ativa: 'Jogando agora', finalizada: 'Finalizada', expirada: 'Encerrada (sem sinal)' };
const erro = el('erro');

async function atualizar() {
  const resumo = await supabase.rpc('admin_resumo');
  const historico = await supabase.from('vw_historico')
    .select('aluno, turma, jogo, started_at, duracao_segundos, status')
    .order('started_at', { ascending: false }).limit(20);

  if (resumo.error || historico.error) {
    mostrarMensagem(erro, 'Não foi possível carregar os dados: ' + (resumo.error || historico.error).message);
    return;
  }
  esconderMensagem(erro);
  const d = resumo.data;
  el('nAlunos').textContent = d.alunos_cadastrados;
  el('nJogos').textContent = d.jogos_disponiveis;
  el('nAgora').textContent = d.jogando_agora;
  el('nPartidas').textContent = d.total_partidas;
  el('nTempo').textContent = formatarDuracao(d.tempo_total_segundos);

  const corpo = el('corpoPartidas');
  corpo.innerHTML = '';
  if (!historico.data.length) {
    const td = corpo.insertRow().insertCell(); td.colSpan = 7; td.textContent = 'Nenhuma partida registrada ainda.';
  }
  historico.data.forEach((p) => {
    const inicio = new Date(p.started_at);
    const linha = corpo.insertRow();
    linha.insertCell().textContent = p.aluno;
    linha.insertCell().textContent = p.turma || '—';
    linha.insertCell().textContent = p.jogo;
    linha.insertCell().textContent = inicio.toLocaleDateString('pt-BR');
    linha.insertCell().textContent = inicio.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    linha.insertCell().textContent = formatarDuracao(p.duracao_segundos);
    const etiqueta = document.createElement('span');
    etiqueta.className = 'etiqueta ' + (p.status === 'expirada' ? 'off' : 'on');
    etiqueta.textContent = SITUACAO[p.status] || p.status;
    linha.insertCell().appendChild(etiqueta);
  });
}

// ---- Retenção de dados (LGPD): a função do banco confere se é administrador ----
async function retencao(confirmar) {
  const msg = el('msgRetencao');
  const dias = Number(el('diasRetencao').value);
  if (!Number.isInteger(dias) || dias < 30) return mostrarMensagem(msg, 'Informe um número inteiro de dias (mínimo 30).');
  const { data, error } = await supabase.rpc('admin_apagar_partidas_antigas', { p_dias: dias, p_confirmar: confirmar });
  if (error) return mostrarMensagem(msg, 'Não foi possível concluir: ' + error.message);
  if (confirmar) { mostrarMensagem(msg, `${data} partida(s) apagada(s).`, 'sucesso'); atualizar(); }
  else mostrarMensagem(msg, `${data} partida(s) com mais de ${dias} dias seriam apagadas.`, 'sucesso');
}
el('btnContar').addEventListener('click', () => retencao(false));
el('btnApagar').addEventListener('click', async () => {
  const dias = Number(el('diasRetencao').value);
  if (!confirm(`Apagar DEFINITIVAMENTE todas as partidas com mais de ${dias} dias? Esta ação não pode ser desfeita.`)) return;
  retencao(true);
});

await atualizar();
setInterval(atualizar, 15000);
