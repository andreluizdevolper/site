// =====================================================================
// GERENCIAMENTO DE JOGOS (só professora)
// Aqui falamos direto com a tabela "games". Quem garante que só a professora
// consegue gravar é a policy "games_admin_escrita" (RLS) + as regras (CHECK)
// do banco. Esta tela só valida antes para dar mensagens amigáveis.
// =====================================================================
import { supabase } from './supabase.js';
import { exigirAcesso, sair } from './auth.js';
import { CATEGORIAS, caminhoValido, imagemValida } from './catalogo.js';
import { mostrarMensagem, esconderMensagem, definirOcupado } from './interface.js';

await exigirAcesso(['admin'], '../');
document.getElementById('btnSair').addEventListener('click', sair);

const form = document.getElementById('formJogo');
const aviso = document.getElementById('mensagem');
const corpo = document.getElementById('corpoTabela');
const botaoSalvar = document.getElementById('btnSalvar');
const botaoCancelar = document.getElementById('btnCancelar');
const campo = (id) => document.getElementById(id);

let jogos = [];
let idEmEdicao = null; // null = adicionando; senão = editando esse jogo

CATEGORIAS.forEach((c) => {
  const o = document.createElement('option'); o.value = c.nome; o.textContent = c.nome;
  campo('categoria').appendChild(o);
});

function limparFormulario() {
  idEmEdicao = null;
  form.reset();
  campo('ativo').checked = true;
  document.getElementById('tituloForm').textContent = 'Adicionar jogo';
  botaoCancelar.hidden = true;
  esconderMensagem(aviso);
}

function preencherParaEditar(j) {
  idEmEdicao = j.id;
  campo('nome').value = j.nome; campo('categoria').value = j.categoria;
  campo('descricao').value = j.descricao; campo('caminho').value = j.caminho;
  campo('imagem').value = j.imagem || ''; campo('ativo').checked = j.ativo; campo('destaque').checked = j.destaque;
  document.getElementById('tituloForm').textContent = 'Editar jogo';
  botaoCancelar.hidden = false;
  esconderMensagem(aviso);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function criarBotao(texto, classe, aoClicar) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'mini ' + classe; b.textContent = texto;
  b.addEventListener('click', aoClicar);
  return b;
}

function etiqueta(ligado, textoOn, textoOff) {
  const s = document.createElement('span');
  s.className = 'etiqueta ' + (ligado ? 'on' : 'off');
  s.textContent = ligado ? textoOn : textoOff;
  return s;
}

function desenharTabela() {
  corpo.innerHTML = '';
  if (!jogos.length) {
    const tr = corpo.insertRow(); const td = tr.insertCell();
    td.colSpan = 5; td.textContent = 'Nenhum jogo cadastrado ainda.';
    return;
  }
  jogos.forEach((j) => {
    const tr = corpo.insertRow();
    tr.insertCell().textContent = j.nome;
    tr.insertCell().textContent = j.categoria;
    tr.insertCell().appendChild(etiqueta(j.ativo, 'Ativo', 'Desativado'));
    tr.insertCell().appendChild(etiqueta(j.destaque, 'Sim', 'Não'));
    const acoes = document.createElement('div'); acoes.className = 'acoes';
    acoes.append(
      criarBotao('Editar', '', () => preencherParaEditar(j)),
      criarBotao(j.ativo ? 'Desativar' : 'Ativar', '', () => alternarAtivo(j)),
      criarBotao('Remover', 'perigo', () => remover(j)),
    );
    tr.insertCell().appendChild(acoes);
  });
}

async function carregar() {
  const { data, error } = await supabase.from('games').select('*').order('created_at', { ascending: false });
  if (error) { mostrarMensagem(aviso, 'Não foi possível carregar os jogos: ' + error.message); return; }
  jogos = data;
  desenharTabela();
}

async function alternarAtivo(j) {
  const { error } = await supabase.from('games').update({ ativo: !j.ativo }).eq('id', j.id);
  if (error) return mostrarMensagem(aviso, 'Não foi possível alterar: ' + error.message);
  mostrarMensagem(aviso, `"${j.nome}" ${j.ativo ? 'desativado' : 'ativado'}.`, 'sucesso');
  carregar();
}

async function remover(j) {
  if (!confirm(`Remover "${j.nome}"? Se ele já tiver partidas registradas, o sistema vai recusar (use Desativar).`)) return;
  const { error } = await supabase.from('games').delete().eq('id', j.id);
  if (error) {
    // 23503 = o jogo ainda é usado por partidas (protege o histórico dos alunos)
    return mostrarMensagem(aviso, error.code === '23503'
      ? 'Este jogo já tem partidas registradas e não pode ser removido. Use "Desativar".'
      : 'Não foi possível remover: ' + error.message);
  }
  mostrarMensagem(aviso, `"${j.nome}" removido.`, 'sucesso');
  if (idEmEdicao === j.id) limparFormulario();
  carregar();
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  esconderMensagem(aviso);
  const dados = {
    nome: campo('nome').value.trim(),
    categoria: campo('categoria').value,
    descricao: campo('descricao').value.trim(),
    caminho: campo('caminho').value.trim(),
    imagem: campo('imagem').value.trim() || null,
    ativo: campo('ativo').checked,
    destaque: campo('destaque').checked,
  };
  if (dados.nome.length < 2) return mostrarMensagem(aviso, 'Digite o nome do jogo.');
  if (!caminhoValido(dados.caminho)) return mostrarMensagem(aviso, 'Endereço do jogo inválido. Use "jogos/pasta/index.html" ou um endereço https://.');
  if (!imagemValida(dados.imagem)) return mostrarMensagem(aviso, 'Imagem inválida. Use "img/arquivo.png" ou um endereço https://.');

  definirOcupado(botaoSalvar, true, 'Salvar jogo');
  const consulta = idEmEdicao
    ? supabase.from('games').update(dados).eq('id', idEmEdicao)
    : supabase.from('games').insert(dados);
  const { error } = await consulta;
  definirOcupado(botaoSalvar, false, 'Salvar jogo');

  if (error) return mostrarMensagem(aviso, 'Não foi possível salvar: ' + error.message);
  const estavaEditando = idEmEdicao !== null;
  limparFormulario();
  mostrarMensagem(aviso, estavaEditando ? 'Jogo atualizado!' : 'Jogo adicionado!', 'sucesso');
  carregar();
});

botaoCancelar.addEventListener('click', limparFormulario);
carregar();
