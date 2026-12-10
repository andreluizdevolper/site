// Abre o jogo e liga o cronômetro (js/cronometro.js).
// A partida só é registrada AQUI, quando o aluno realmente abre o jogo
// (e não ao ver a vitrine). Se o registro falhar, o jogo não abre:
// assim nenhuma partida fica sem monitoramento.
// O jogo roda num quadro isolado (sandbox): não acessa a sessão do aluno nem o Supabase.
import { supabase } from './supabase.js';
import { exigirAcesso } from './auth.js';
import { caminhoValido } from './catalogo.js';
import { mostrarMensagem, esconderMensagem } from './interface.js';
import { criarCronometro } from './cronometro.js';

// Se o navegador restaurar a página do cache ao voltar, recarrega para abrir partida nova.
window.addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

await exigirAcesso(['aluno', 'admin']);

const el = (id) => document.getElementById(id);
const erro = el('erro');
const quadro = el('quadroJogo');
const idJogo = new URLSearchParams(location.search).get('id');

const { data: jogo } = idJogo
  ? await supabase.from('games').select('id, nome, caminho').eq('id', idJogo).maybeSingle()
  : { data: null };

function formatarRelogio(total) {
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

if (!jogo || !caminhoValido(jogo.caminho)) {
  el('tituloJogo').textContent = 'Jogo não encontrado';
  mostrarMensagem(erro, 'Esse jogo não existe ou não está disponível.');
} else {
  document.title = `${jogo.nome} — Poki da Tia Sol`;
  el('tituloJogo').textContent = jogo.nome;

  let semConexao = false;
  const textoEstado = {
    jogando: '▶ Jogando', pausado: '⏸ Pausado — volte para esta janela',
    perguntando: '⏸ Aguardando você', encerrado: '■ Encerrada', parado: '',
  };

  const cronometro = criarCronometro(jogo.id, {
    aoAtualizarTempo: (seg) => { el('relogio').textContent = '⏱ ' + formatarRelogio(seg); },
    aoMudarEstado: (estado, motivo) => {
      el('estadoJogo').textContent = semConexao ? '📡 Sem conexão — o tempo não está sendo contado' : textoEstado[estado];
      el('dialogoPresenca').hidden = estado !== 'perguntando';
      el('dialogoEncerrada').hidden = !(estado === 'encerrado' && motivo === 'inatividade');
    },
    aoConexao: (ok) => {
      semConexao = !ok;
      el('estadoJogo').textContent = ok ? '▶ Jogando' : '📡 Sem conexão — o tempo não está sendo contado';
    },
  });

  async function abrir() {
    esconderMensagem(erro);
    try {
      await cronometro.iniciar();               // 1) registra a partida no banco
      quadro.src = jogo.caminho;                // 2) só então abre o jogo
      quadro.hidden = false;
    } catch (e) {
      mostrarMensagem(erro, 'Não foi possível iniciar a partida. Verifique a internet e recarregue a página.');
    }
  }
  await abrir();

  // O jogo (opcionalmente) avisa que o aluno está ativo: veja jogos/poki-atividade.js
  window.addEventListener('message', (e) => {
    if (e.source === quadro.contentWindow && e.data && e.data.tipo === 'poki-atividade') cronometro.registrarAtividade();
  });

  el('btnEstouAqui').addEventListener('click', () => cronometro.confirmarPresenca());
  el('btnNovaPartida').addEventListener('click', async () => {
    try { await cronometro.novaPartida(); quadro.src = jogo.caminho; } catch (e) { mostrarMensagem(erro, 'Não foi possível iniciar a partida.'); }
  });

  // "Voltar" encerra a partida no servidor antes de sair.
  el('btnVoltar').addEventListener('click', async (e) => {
    e.preventDefault();
    await cronometro.encerrar('saiu');
    location.href = 'jogos.html';
  });
}
