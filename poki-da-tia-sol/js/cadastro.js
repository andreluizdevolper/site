import { supabase } from './supabase.js';
import { cadastrar, traduzirErro, carregarContexto, AREAS, CADASTRO_ABERTO } from './auth.js';

if (!CADASTRO_ABERTO) location.replace('login.html'); // cadastro fechado: só a professora cria contas
import { mostrarMensagem, esconderMensagem, ligarOlho, definirOcupado } from './interface.js';

const form = document.getElementById('formCadastro');
const aviso = document.getElementById('mensagem');
const botao = document.getElementById('btnCadastrar');
const seletorTurma = document.getElementById('turma');

ligarOlho(document.getElementById('verSenha'), document.getElementById('senha'));

// Lista as turmas que o professor cadastrou (leitura permitida pela policy "classes_leitura").
async function carregarTurmas() {
  const { data, error } = await supabase.from('classes').select('id, nome').order('nome');
  seletorTurma.innerHTML = '';
  const opcaoVazia = document.createElement('option');
  opcaoVazia.value = '';
  opcaoVazia.textContent = error ? 'Não foi possível carregar as turmas' : (data.length ? 'Escolha sua turma' : 'Nenhuma turma cadastrada ainda');
  seletorTurma.appendChild(opcaoVazia);
  (data || []).forEach((turma) => {
    const opcao = document.createElement('option');
    opcao.value = turma.id;
    opcao.textContent = turma.nome; // textContent: seguro contra XSS
    seletorTurma.appendChild(opcao);
  });
}
carregarTurmas();

form.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  esconderMensagem(aviso);

  const dados = {
    nome: document.getElementById('nome').value,
    nomeUsuario: document.getElementById('nomeUsuario').value,
    email: document.getElementById('email').value,
    senha: document.getElementById('senha').value,
    turmaId: seletorTurma.value,
    consentimento: document.getElementById('consentimento').checked,
  };

  // Validação no navegador (a validação final também existe no banco: constraints do schema.sql)
  if (dados.nome.trim().length < 2) return mostrarMensagem(aviso, 'Digite seu nome.');
  if (!/^[a-z0-9_.]{3,20}$/.test(dados.nomeUsuario.trim().toLowerCase()))
    return mostrarMensagem(aviso, 'Nome de usuário inválido. Use de 3 a 20 letras minúsculas, números, ponto ou _.');
  if (dados.email.trim() && !dados.email.includes('@')) return mostrarMensagem(aviso, 'E-mail inválido.');
  if (dados.senha.length < 8) return mostrarMensagem(aviso, 'A senha precisa ter pelo menos 8 caracteres.');
  if (!dados.consentimento) return mostrarMensagem(aviso, 'É preciso marcar a autorização do responsável.');

  definirOcupado(botao, true, 'Criar conta');
  try {
    const resultado = await cadastrar(dados);
    if (!resultado.session) {
      mostrarMensagem(aviso, 'Conta criada! Confira seu e-mail para confirmar o cadastro.', 'sucesso');
      definirOcupado(botao, false, 'Criar conta');
      return;
    }
    const contexto = await carregarContexto();
    location.replace(AREAS[contexto?.papel || 'aluno']);
  } catch (erro) {
    mostrarMensagem(aviso, traduzirErro(erro));
    definirOcupado(botao, false, 'Criar conta');
  }
});
