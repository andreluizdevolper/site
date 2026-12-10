// =====================================================================
// GERENCIAMENTO DE ALUNOS (só professora)
// - Lista e métricas: rpc admin_listar_alunos()  (servidor confere se é admin)
// - Ativar/desativar e mudar turma: rpc admin_definir_ativo / admin_definir_turma
// - Criar aluno, trocar senha, excluir: Edge Function "admin-alunos", que usa a
//   chave de serviço NO SERVIDOR (ela nunca chega ao navegador).
// =====================================================================
import { supabase } from './supabase.js';
import { exigirAcesso, sair } from './auth.js';
import { formatarDuracao, mostrarMensagem, esconderMensagem, definirOcupado } from './interface.js';

await exigirAcesso(['admin'], '../');
document.getElementById('btnSair').addEventListener('click', sair);

const el = (id) => document.getElementById(id);
const geral = el('mensagemGeral');
let alunos = [];
let turmas = [];

// ---- chamada segura à Edge Function ----
async function chamarFuncao(corpo) {
  const { data, error } = await supabase.functions.invoke('admin-alunos', { body: corpo });
  if (error) {
    let texto = 'Não foi possível concluir a ação.';
    try { const r = await error.context.json(); if (r.erro) texto = r.erro; } catch (_) { /* sem detalhes */ }
    throw new Error(texto);
  }
  if (data?.erro) throw new Error(data.erro);
  return data;
}

function avisar(texto, tipo = 'sucesso') { mostrarMensagem(geral, texto, tipo); window.scrollTo({ top: 0, behavior: 'smooth' }); }

// ---- carregar dados ----
async function carregar() {
  const [respAlunos, respTurmas] = await Promise.all([
    supabase.rpc('admin_listar_alunos'),
    supabase.from('classes').select('id, nome').order('nome'),
  ]);
  if (respAlunos.error || respTurmas.error) {
    return avisar('Não foi possível carregar os dados: ' + (respAlunos.error || respTurmas.error).message, 'erro');
  }
  alunos = respAlunos.data; turmas = respTurmas.data;
  desenharSeletoresTurma(); desenharTurmas(); desenharAlunos();
}

function preencherSeletor(select, rotuloVazio, valorAtual) {
  select.innerHTML = '';
  const vazio = document.createElement('option'); vazio.value = ''; vazio.textContent = rotuloVazio; select.appendChild(vazio);
  turmas.forEach((t) => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.nome; select.appendChild(o); });
  select.value = valorAtual || '';
}
function desenharSeletoresTurma() {
  preencherSeletor(el('novaTurma'), 'Sem turma', el('novaTurma').value);
  preencherSeletor(el('turmaLote'), 'Sem turma', el('turmaLote').value);
  preencherSeletor(el('filtroTurma'), 'Todas as turmas', el('filtroTurma').value);
}

// ---- turmas ----
function desenharTurmas() {
  const lista = el('listaTurmas'); lista.innerHTML = '';
  if (!turmas.length) { const li = document.createElement('li'); li.textContent = 'Nenhuma turma cadastrada.'; lista.appendChild(li); }
  turmas.forEach((t) => {
    const qtd = alunos.filter((a) => a.turma_id === t.id).length;
    const li = document.createElement('li');
    const nome = document.createElement('span'); nome.textContent = `${t.nome} (${qtd} aluno${qtd === 1 ? '' : 's'})`;
    const rem = document.createElement('button'); rem.type = 'button'; rem.className = 'mini perigo'; rem.textContent = 'Remover';
    rem.addEventListener('click', async () => {
      if (!confirm(`Remover a turma "${t.nome}"? Os alunos continuam cadastrados, apenas ficam sem turma.`)) return;
      const { error } = await supabase.from('classes').delete().eq('id', t.id);
      if (error) return avisar('Não foi possível remover a turma.', 'erro');
      avisar('Turma removida.'); carregar();
    });
    li.append(nome, rem); lista.appendChild(li);
  });
}
el('formTurma').addEventListener('submit', async (e) => {
  e.preventDefault();
  const nome = el('nomeTurma').value.trim();
  if (!nome) return avisar('Digite o nome da turma.', 'erro');
  const { error } = await supabase.from('classes').insert({ nome });
  if (error) return avisar(error.code === '23505' ? 'Já existe uma turma com esse nome.' : 'Não foi possível criar a turma.', 'erro');
  el('nomeTurma').value = ''; avisar('Turma criada!'); carregar();
});

// ---- tabela de alunos ----
function botao(texto, classe, aoClicar) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'mini ' + classe; b.textContent = texto;
  b.addEventListener('click', aoClicar); return b;
}

function desenharAlunos() {
  const termo = el('filtroNome').value.trim().toLowerCase();
  const turma = el('filtroTurma').value;
  const lista = alunos.filter((a) => (!turma || a.turma_id === turma) && (!termo || `${a.nome} ${a.nome_usuario}`.toLowerCase().includes(termo)));
  const corpo = el('corpoAlunos'); corpo.innerHTML = '';
  el('contagem').textContent = `${lista.length} de ${alunos.length} aluno(s)`;
  if (!lista.length) { const td = corpo.insertRow().insertCell(); td.colSpan = 7; td.textContent = 'Nenhum aluno encontrado.'; return; }

  lista.forEach((a) => {
    const tr = corpo.insertRow();
    const c1 = tr.insertCell(); c1.textContent = a.nome;
    const peq = document.createElement('small'); peq.textContent = ' @' + a.nome_usuario; c1.appendChild(peq);

    const sel = document.createElement('select');
    preencherSeletor(sel, 'Sem turma', a.turma_id);
    sel.addEventListener('change', async () => {
      const { error } = await supabase.rpc('admin_definir_turma', { p_user_id: a.id, p_turma_id: sel.value || null });
      if (error) return avisar('Não foi possível mudar a turma.', 'erro');
      avisar(`Turma de ${a.nome} atualizada.`); carregar();
    });
    tr.insertCell().appendChild(sel);

    tr.insertCell().textContent = a.partidas;
    tr.insertCell().textContent = formatarDuracao(Number(a.tempo_total_segundos));
    tr.insertCell().textContent = a.ultima_partida ? new Date(a.ultima_partida).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

    const et = document.createElement('span'); et.className = 'etiqueta ' + (a.ativo ? 'on' : 'off'); et.textContent = a.ativo ? 'Ativa' : 'Desativada';
    tr.insertCell().appendChild(et);

    const acoes = document.createElement('div'); acoes.className = 'acoes';
    const verHist = document.createElement('a'); verHist.className = 'mini'; verHist.textContent = 'Histórico'; verHist.href = 'historico.html?aluno=' + encodeURIComponent(a.id);
    verHist.style.textDecoration = 'none';
    acoes.append(
      verHist,
      botao(a.ativo ? 'Desativar' : 'Ativar', '', async () => {
        const { error } = await supabase.rpc('admin_definir_ativo', { p_user_id: a.id, p_ativo: !a.ativo });
        if (error) return avisar('Não foi possível alterar a conta.', 'erro');
        avisar(`Conta de ${a.nome} ${a.ativo ? 'desativada' : 'ativada'}.`); carregar();
      }),
      botao('Nova senha', '', async () => {
        const senha = prompt(`Nova senha para ${a.nome} (mínimo 8 caracteres):`);
        if (senha === null) return;
        try { await chamarFuncao({ acao: 'redefinir_senha', user_id: a.id, senha }); avisar(`Senha de ${a.nome} alterada.`); }
        catch (e) { avisar(e.message, 'erro'); }
      }),
      botao('Excluir', 'perigo', async () => {
        const digitado = prompt(`ATENÇÃO: isto apaga a conta de ${a.nome} e TODO o histórico de partidas, sem volta.\nPara confirmar, digite o usuário: ${a.nome_usuario}`);
        if (digitado === null) return;
        if (digitado.trim() !== a.nome_usuario) return avisar('Usuário digitado não confere. Nada foi excluído.', 'erro');
        try { await chamarFuncao({ acao: 'excluir', user_id: a.id }); avisar(`${a.nome} foi excluído.`); carregar(); }
        catch (e) { avisar(e.message, 'erro'); }
      }),
    );
    tr.insertCell().appendChild(acoes);
  });
}
el('filtroNome').addEventListener('input', desenharAlunos);
el('filtroTurma').addEventListener('change', desenharAlunos);

// ---- cadastrar um aluno ----
const USUARIO_OK = /^[a-z0-9_.]{3,20}$/;
el('formAluno').addEventListener('submit', async (e) => {
  e.preventDefault();
  const aviso = el('mensagemAluno'); esconderMensagem(aviso);
  const dados = {
    acao: 'criar', nome: el('novoNome').value.trim(), nome_usuario: el('novoUsuario').value.trim().toLowerCase(),
    senha: el('novaSenha').value, turma_id: el('novaTurma').value, consentimento: el('novoConsentimento').checked,
  };
  if (dados.nome.length < 2) return mostrarMensagem(aviso, 'Digite o nome do aluno.');
  if (!USUARIO_OK.test(dados.nome_usuario)) return mostrarMensagem(aviso, 'Usuário inválido: 3 a 20 letras minúsculas, números, ponto ou _.');
  if (dados.senha.length < 8) return mostrarMensagem(aviso, 'A senha precisa ter pelo menos 8 caracteres.');
  if (!dados.consentimento) return mostrarMensagem(aviso, 'Confirme a autorização do responsável.');

  definirOcupado(el('btnCriar'), true, 'Cadastrar aluno');
  try {
    await chamarFuncao(dados);
    mostrarMensagem(aviso, `Aluno ${dados.nome} cadastrado! Usuário: ${dados.nome_usuario}`, 'sucesso');
    el('novoNome').value = ''; el('novoUsuario').value = ''; el('novaSenha').value = ''; el('novoConsentimento').checked = false;
    carregar();
  } catch (erro) { mostrarMensagem(aviso, erro.message); }
  definirOcupado(el('btnCriar'), false, 'Cadastrar aluno');
});

// ---- cadastrar vários ----
el('formLote').addEventListener('submit', async (e) => {
  e.preventDefault();
  const saida = el('resultadoLote'); saida.innerHTML = '';
  const linhas = el('lote').value.split('\n').map((l) => l.trim()).filter(Boolean);
  const linha = (txt) => { const li = document.createElement('li'); li.textContent = txt; saida.appendChild(li); };
  if (!linhas.length) return linha('Cole pelo menos uma linha.');
  if (linhas.length > 60) return linha('Máximo de 60 alunos por vez.');
  if (!el('consentimentoLote').checked) return linha('Confirme a autorização dos responsáveis.');

  definirOcupado(el('btnLote'), true, 'Cadastrar todos');
  let criados = 0;
  for (const texto of linhas) {
    const [nome = '', usuario = '', senha = ''] = texto.split(';').map((p) => p.trim());
    try {
      await chamarFuncao({ acao: 'criar', nome, nome_usuario: usuario.toLowerCase(), senha, turma_id: el('turmaLote').value, consentimento: true });
      linha(`✔ ${nome} (${usuario}) cadastrado`); criados++;
    } catch (erro) { linha(`✖ ${nome} (${usuario}): ${erro.message}`); }
  }
  linha(`Concluído: ${criados} de ${linhas.length} cadastrados.`);
  definirOcupado(el('btnLote'), false, 'Cadastrar todos');
  carregar();
});

carregar();
