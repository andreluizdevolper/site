// =====================================================================
// CRONÔMETRO DAS PARTIDAS
//
// Quem manda no tempo é o SERVIDOR (funções do banco em schema.sql/etapa5.sql).
// Este arquivo só decide QUANDO avisar o servidor. Nunca enviamos horário nem
// duração: o navegador só diz "ainda estou jogando" (batimento), e o servidor
// soma o tempo com o relógio dele (no máximo 30 s por batimento).
//
// Ciclo de vida:
//  iniciar()   -> rpc iniciar_sessao_jogo     (cria a partida no banco)
//  a cada 15 s -> rpc batimento_sessao        (só se a aba estiver ativa)
//  pausa       -> aba escondida / janela sem foco: manda 1 batimento e para
//  volta       -> rpc retomar_sessao          (não conta o tempo ausente)
//  10 min sem sinal de atividade -> pergunta "Ainda está jogando?";
//     sem resposta em 60 s -> encerra a partida por inatividade
//  sair/fechar -> rpc encerrar_sessao_jogo    (se a aba fechar de surpresa ou a
//                 internet cair, o servidor encerra sozinho após 2 min sem batimento)
// =====================================================================
import { supabase, SUPABASE_URL, SUPABASE_CHAVE_PUBLICA } from './supabase.js';

const INTERVALO_BATIMENTO_MS = 15_000;
const LIMITE_SEM_ATIVIDADE_MS = 10 * 60_000;
const TEMPO_PARA_RESPONDER_MS = 60_000;

export function criarCronometro(gameId, ouvinte) {
  let sessaoId = null;
  let estado = 'parado'; // 'jogando' | 'pausado' | 'perguntando' | 'encerrado'
  let segundosServidor = 0;   // último total confirmado pelo servidor
  let marcaLocal = 0;         // quando recebemos esse total (só para exibir o relógio)
  let ultimaAtividade = Date.now();
  let semConexao = false;
  let tokenAtual = null;
  let timerBatimento, timerVerificacao, timerExibicao, timerResposta;

  // O token é guardado aqui para podermos avisar o servidor mesmo quando a aba está fechando.
  supabase.auth.getSession().then(({ data }) => { tokenAtual = data.session?.access_token || null; });
  supabase.auth.onAuthStateChange((_evento, sessao) => { tokenAtual = sessao?.access_token || null; });

  const abaAtiva = () => document.visibilityState === 'visible' && document.hasFocus();
  const mudarEstado = (novo, motivo) => { estado = novo; ouvinte.aoMudarEstado(novo, motivo); };

  function segundosExibidos() {
    if (estado !== 'jogando' || semConexao) return segundosServidor;
    const extra = Math.floor((performance.now() - marcaLocal) / 1000);
    return segundosServidor + Math.min(extra, 30);
  }

  async function abrirPartida() {
    const { data, error } = await supabase.rpc('iniciar_sessao_jogo', { p_game_id: gameId });
    if (error) throw error;
    sessaoId = data;
    segundosServidor = 0;
    marcaLocal = performance.now();
    ultimaAtividade = Date.now();
    semConexao = false;
  }

  async function batimento() {
    if (estado !== 'jogando' || !sessaoId) return;
    try {
      if (semConexao) await retomarNoServidor(); // não conta o tempo em que ficou sem internet
      const { data, error } = await supabase.rpc('batimento_sessao', { p_session_id: sessaoId });
      if (error) throw error;
      segundosServidor = data;
      marcaLocal = performance.now();
      definirConexao(true);
    } catch (erro) {
      await tratarFalha(erro);
    }
  }

  async function retomarNoServidor() {
    const { error } = await supabase.rpc('retomar_sessao', { p_session_id: sessaoId });
    if (error) throw error;
    marcaLocal = performance.now();
  }

  // Partida expirada no servidor => abre uma nova. Outro erro => provável falta de internet.
  async function tratarFalha(erro) {
    if ((erro?.message || '').includes('Sessão não está ativa')) {
      try { await abrirPartida(); definirConexao(true); return; } catch (e) { erro = e; }
    }
    definirConexao(false);
  }

  function definirConexao(ok) {
    if (semConexao === !ok) return;
    semConexao = !ok;
    ouvinte.aoConexao(ok);
  }

  async function pausar() {
    if (estado !== 'jogando') return;
    await batimento(); // credita o tempo até este instante
    if (estado === 'jogando') mudarEstado('pausado');
  }

  async function voltar() {
    if (estado !== 'pausado' && estado !== 'perguntando') return;
    try { await retomarNoServidor(); } catch (erro) { await tratarFalha(erro); }
    ultimaAtividade = Date.now();
    mudarEstado('jogando');
  }

  function avaliarFoco() {
    setTimeout(() => { // pequena espera: clicar dentro do jogo move o foco para o iframe
      if (abaAtiva() && estado === 'pausado') voltar();
      else if (!abaAtiva() && estado === 'jogando') pausar();
    }, 200);
  }

  async function perguntarSeEstaJogando() {
    await batimento();
    if (estado !== 'jogando') return;
    mudarEstado('perguntando');
    timerResposta = setTimeout(() => encerrar('inatividade'), TEMPO_PARA_RESPONDER_MS);
  }

  function registrarAtividade() { ultimaAtividade = Date.now(); }

  async function confirmarPresenca() {
    clearTimeout(timerResposta);
    await voltar();
  }

  async function encerrar(motivo = 'saiu') {
    if (estado === 'encerrado' || !sessaoId) return 0;
    const contarIntervalo = estado === 'jogando' && !semConexao;
    mudarEstado('encerrado', motivo);
    clearInterval(timerBatimento); clearInterval(timerVerificacao); clearInterval(timerExibicao); clearTimeout(timerResposta);
    const { data } = await supabase.rpc('encerrar_sessao_jogo', { p_session_id: sessaoId, p_contar_intervalo: contarIntervalo });
    return data ?? segundosServidor;
  }

  // Chamado quando a aba está sendo fechada: não dá para esperar resposta, então usamos
  // fetch com keepalive (o navegador termina de enviar mesmo com a página fechando).
  function encerrarAoSair() {
    if (estado === 'encerrado' || !sessaoId || !tokenAtual) return;
    const contar = estado === 'jogando' && !semConexao;
    estado = 'encerrado';
    fetch(`${SUPABASE_URL}/rest/v1/rpc/encerrar_sessao_jogo`, {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_CHAVE_PUBLICA, Authorization: `Bearer ${tokenAtual}` },
      body: JSON.stringify({ p_session_id: sessaoId, p_contar_intervalo: contar }),
    }).catch(() => {});
  }

  function ligarEventos() {
    ['pointerdown', 'keydown', 'touchstart', 'mousemove'].forEach((nome) =>
      document.addEventListener(nome, registrarAtividade, { passive: true }));
    document.addEventListener('visibilitychange', avaliarFoco);
    window.addEventListener('focus', avaliarFoco);
    window.addEventListener('blur', avaliarFoco);
    window.addEventListener('pagehide', encerrarAoSair);
  }

  return {
    // Começa uma partida. Só deve ser chamado quando o aluno realmente entrou no jogo.
    async iniciar() {
      await abrirPartida();
      mudarEstado(abaAtiva() ? 'jogando' : 'pausado');
      ligarEventos();
      timerBatimento = setInterval(batimento, INTERVALO_BATIMENTO_MS);
      timerVerificacao = setInterval(() => {
        if (estado === 'jogando' && Date.now() - ultimaAtividade > LIMITE_SEM_ATIVIDADE_MS) perguntarSeEstaJogando();
      }, 5_000);
      timerExibicao = setInterval(() => ouvinte.aoAtualizarTempo(segundosExibidos()), 1_000);
    },
    // Depois de "encerrada por inatividade", o aluno pode começar outra partida.
    async novaPartida() {
      await abrirPartida();
      mudarEstado('jogando');
      timerBatimento = setInterval(batimento, INTERVALO_BATIMENTO_MS);
      timerVerificacao = setInterval(() => {
        if (estado === 'jogando' && Date.now() - ultimaAtividade > LIMITE_SEM_ATIVIDADE_MS) perguntarSeEstaJogando();
      }, 5_000);
      timerExibicao = setInterval(() => ouvinte.aoAtualizarTempo(segundosExibidos()), 1_000);
    },
    registrarAtividade,
    confirmarPresenca,
    encerrar,
  };
}
