import { entrar, carregarContexto, recuperarSenha, traduzirErro, AREAS, CADASTRO_ABERTO } from './auth.js';
import { mostrarMensagem, esconderMensagem, ligarOlho, definirOcupado } from './interface.js';

const formLogin = document.getElementById('formLogin');
const campoUsuario = document.getElementById('identificador');
const campoSenha = document.getElementById('senha');
const aviso = document.getElementById('mensagem');
const botaoEntrar = document.getElementById('btnEntrar');

ligarOlho(document.getElementById('verSenha'), campoSenha);
if (!CADASTRO_ABERTO) document.getElementById('blocoCadastro').hidden = true;

// Se já estiver logado, vai direto para a área certa.
(async () => {
  const contexto = await carregarContexto();
  if (contexto?.perfil?.ativo) location.replace(AREAS[contexto.papel]);
})();

formLogin.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  esconderMensagem(aviso);

  const usuario = campoUsuario.value.trim();
  const senha = campoSenha.value;
  if (!usuario || !senha) {
    mostrarMensagem(aviso, 'Preencha o usuário e a senha.');
    return;
  }

  definirOcupado(botaoEntrar, true, 'Entrar');
  try {
    const papel = await entrar(usuario, senha); // 'aluno' ou 'admin', vindo do servidor
    location.replace(AREAS[papel]);
  } catch (erro) {
    mostrarMensagem(aviso, traduzirErro(erro));
    definirOcupado(botaoEntrar, false, 'Entrar');
  }
});

// ---- Esqueci minha senha ----
const formRecuperar = document.getElementById('formRecuperar');
const avisoRecuperar = document.getElementById('mensagemRecuperar');
const botaoRecuperar = document.getElementById('btnRecuperar');

document.getElementById('btnEsqueci').addEventListener('click', () => {
  formRecuperar.hidden = !formRecuperar.hidden;
});

formRecuperar.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  esconderMensagem(avisoRecuperar);
  const email = document.getElementById('emailRecuperar').value.trim();
  if (!email.includes('@')) {
    mostrarMensagem(avisoRecuperar, 'Digite um e-mail válido.');
    return;
  }
  definirOcupado(botaoRecuperar, true, 'Enviar link');
  try {
    await recuperarSenha(email);
    // Mesma resposta exista ou não o e-mail (não revela quem tem conta).
    mostrarMensagem(avisoRecuperar, 'Se esse e-mail estiver cadastrado, o link chegará em alguns minutos.', 'sucesso');
  } catch (erro) {
    mostrarMensagem(avisoRecuperar, traduzirErro(erro));
  }
  definirOcupado(botaoRecuperar, false, 'Enviar link');
});
