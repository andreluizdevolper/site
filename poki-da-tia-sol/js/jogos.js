// =====================================================================
// VITRINE DE JOGOS
// Os jogos vêm da tabela "games" do Supabase. A policy "games_leitura" já
// garante que o aluno só recebe jogos ATIVOS. Para adicionar jogos, use
// o painel (admin/jogos.html): esta página não precisa ser alterada.
// =====================================================================
import { supabase } from './supabase.js';
import { exigirAcesso, sair } from './auth.js';
import { CATEGORIAS, infoCategoria, imagemValida } from './catalogo.js';
import { mostrarMensagem } from './interface.js';

const contexto = await exigirAcesso(['aluno', 'admin']);
document.getElementById('nomeUsuario').textContent = contexto.perfil.nome;
document.getElementById('btnSair').addEventListener('click', sair);
if (contexto.papel === 'admin') document.getElementById('linkPainel').hidden = false;

const areaSecoes = document.getElementById('secoes');
const campoBusca = document.getElementById('busca');
const areaCategorias = document.getElementById('categorias');

let jogos = [];
let idsPopulares = [];
let categoriaAtual = '';

function criarCard(jogo) {
  const info = infoCategoria(jogo.categoria);
  const card = document.createElement('article');
  card.className = 'card-jogo';

  const capa = document.createElement('div');
  capa.className = 'capa';
  capa.style.background = info.cor;
  if (jogo.imagem && imagemValida(jogo.imagem)) {
    const img = document.createElement('img');
    img.src = jogo.imagem; img.alt = ''; img.loading = 'lazy';
    capa.appendChild(img);
  } else {
    capa.textContent = info.emoji;
  }
  const selo = document.createElement('span');
  selo.className = 'selo'; selo.textContent = jogo.categoria;
  capa.appendChild(selo);

  const corpo = document.createElement('div');
  corpo.className = 'card-corpo';
  const titulo = document.createElement('h3'); titulo.textContent = jogo.nome;
  const desc = document.createElement('p'); desc.textContent = jogo.descricao;
  const botao = document.createElement('a');
  botao.className = 'botao botao-principal';
  botao.href = 'jogar.html?id=' + encodeURIComponent(jogo.id);
  botao.textContent = '▶ Jogar';
  corpo.append(titulo, desc, botao);

  card.append(capa, corpo);
  return card;
}

function criarSecao(titulo, lista, mensagemVazia) {
  if (!lista.length && !mensagemVazia) return;
  const h = document.createElement('h2'); h.className = 'secao-titulo'; h.textContent = titulo;
  areaSecoes.appendChild(h);
  if (!lista.length) {
    const v = document.createElement('div'); v.className = 'vazio'; v.textContent = mensagemVazia;
    areaSecoes.appendChild(v);
    return;
  }
  const grade = document.createElement('div'); grade.className = 'grade-jogos';
  lista.forEach((j) => grade.appendChild(criarCard(j)));
  areaSecoes.appendChild(grade);
}

function desenhar() {
  areaSecoes.innerHTML = '';
  const termo = campoBusca.value.trim().toLowerCase();

  if (!jogos.length) {
    criarSecao('Jogos', [], 'Ainda não há jogos disponíveis. Volte em breve!');
    return;
  }
  if (termo || categoriaAtual) {
    const achados = jogos.filter((j) =>
      (!categoriaAtual || j.categoria === categoriaAtual) &&
      (!termo || `${j.nome} ${j.descricao}`.toLowerCase().includes(termo)));
    criarSecao('Resultados', achados, 'Nenhum jogo encontrado. Tente outra busca.');
    return;
  }
  criarSecao('⭐ Jogos em destaque', jogos.filter((j) => j.destaque));
  criarSecao('🔥 Mais populares', idsPopulares.map((id) => jogos.find((j) => j.id === id)).filter(Boolean));
  criarSecao('🆕 Adicionados recentemente', jogos.slice(0, 8)); // já vem ordenado do mais novo
}

function desenharCategorias() {
  areaCategorias.innerHTML = '';
  [{ nome: '' , rotulo: 'Todos' }, ...CATEGORIAS.map((c) => ({ nome: c.nome, rotulo: `${c.emoji} ${c.nome}` }))].forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip' + (c.nome === categoriaAtual ? ' ativo' : '');
    b.textContent = c.rotulo;
    b.addEventListener('click', () => { categoriaAtual = c.nome; desenharCategorias(); desenhar(); });
    areaCategorias.appendChild(b);
  });
}

async function carregar() {
  const [respJogos, respPop] = await Promise.all([
    supabase.from('games').select('id, nome, descricao, categoria, imagem, destaque, created_at')
      .eq('ativo', true).order('created_at', { ascending: false }),
    supabase.rpc('jogos_populares', { p_limite: 8 }),
  ]);
  if (respJogos.error) {
    mostrarMensagem(document.getElementById('erro'), 'Não foi possível carregar os jogos. Tente recarregar a página.');
    return;
  }
  jogos = respJogos.data;
  idsPopulares = (respPop.data || []).map((p) => p.game_id);
  desenhar();
}

campoBusca.addEventListener('input', desenhar);
document.getElementById('formBusca').addEventListener('submit', (e) => { e.preventDefault(); desenhar(); });
desenharCategorias();
carregar();
