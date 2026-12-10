// PERFIL DO JOGADOR: mostra só os dados do próprio aluno.
// A policy "sessions_leitura" do banco garante que, mesmo que alguém altere este
// código, só voltam as partidas de quem está logado.
import { supabase } from './supabase.js';
import { exigirAcesso, sair } from './auth.js';
import { formatarDuracao, mostrarMensagem, esconderMensagem } from './interface.js';

const contexto = await exigirAcesso(['aluno', 'admin']);
const el = (id) => document.getElementById(id);
el('btnSair').addEventListener('click', sair);
el('saudacao').textContent = `Olá, ${contexto.perfil.nome}!`;
el('nome').value = contexto.perfil.nome;

let nomeTurma = 'sem turma';
if (contexto.perfil.turma_id) {
  const { data } = await supabase.from('classes').select('nome').eq('id', contexto.perfil.turma_id).maybeSingle();
  if (data) nomeTurma = data.nome;
}
el('infoConta').textContent = `Usuário: ${contexto.perfil.nome_usuario} · Turma: ${nomeTurma}`;

const { data: partidas, error } = await supabase
  .from('vw_historico')
  .select('jogo, started_at, duracao_segundos')
  .eq('user_id', contexto.user.id)
  .order('started_at', { ascending: false })
  .limit(500);

if (error) {
  mostrarMensagem(el('erro'), 'Não foi possível carregar seu histórico.');
} else {
  const total = partidas.reduce((soma, p) => soma + p.duracao_segundos, 0);
  const porJogo = new Map();
  partidas.forEach((p) => porJogo.set(p.jogo, (porJogo.get(p.jogo) || 0) + p.duracao_segundos));

  el('nPartidas').textContent = partidas.length;
  el('nTempo').textContent = formatarDuracao(total);
  el('nJogos').textContent = porJogo.size;

  const lista = el('listaJogos');
  if (!porJogo.size) { const li = document.createElement('li'); li.textContent = 'Você ainda não jogou. Escolha um jogo na página inicial!'; lista.appendChild(li); }
  [...porJogo.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([nome, seg]) => {
    const li = document.createElement('li');
    const a = document.createElement('span'); a.textContent = nome;
    const b = document.createElement('strong'); b.textContent = formatarDuracao(seg);
    li.append(a, b); lista.appendChild(li);
  });

  partidas.slice(0, 20).forEach((p) => {
    const linha = el('corpoHistorico').insertRow();
    const inicio = new Date(p.started_at);
    linha.insertCell().textContent = p.jogo;
    linha.insertCell().textContent = inicio.toLocaleDateString('pt-BR');
    linha.insertCell().textContent = inicio.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    linha.insertCell().textContent = formatarDuracao(p.duracao_segundos);
  });
}

// O aluno só pode alterar a coluna "nome" (permissão do banco).
el('formNome').addEventListener('submit', async (e) => {
  e.preventDefault();
  esconderMensagem(el('mensagem'));
  const nome = el('nome').value.trim();
  if (nome.length < 2) return mostrarMensagem(el('mensagem'), 'Digite um nome com pelo menos 2 letras.');
  const { error: erroNome } = await supabase.from('profiles').update({ nome }).eq('id', contexto.user.id);
  if (erroNome) return mostrarMensagem(el('mensagem'), 'Não foi possível salvar o nome.');
  el('saudacao').textContent = `Olá, ${nome}!`;
  mostrarMensagem(el('mensagem'), 'Nome atualizado!', 'sucesso');
});
