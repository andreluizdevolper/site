import { supabase } from './supabase.js';
import { traduzirErro } from './auth.js';
import { mostrarMensagem, ligarOlho, definirOcupado } from './interface.js';

const form = document.getElementById('formNovaSenha');
const aviso = document.getElementById('mensagem');
const botao = document.getElementById('btnSalvar');
ligarOlho(document.getElementById('verSenha'), document.getElementById('novaSenha'));

// O link do e-mail traz um token; o Supabase o troca por uma sessão temporária
// e dispara o evento PASSWORD_RECOVERY.
supabase.auth.onAuthStateChange((evento) => {
  if (evento === 'PASSWORD_RECOVERY') {
    document.getElementById('espera').hidden = true;
    form.hidden = false;
  }
});
setTimeout(() => {
  if (form.hidden) document.getElementById('espera').textContent = 'Link inválido ou expirado. Peça um novo na tela de login.';
}, 4000);

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const senha = document.getElementById('novaSenha').value;
  if (senha.length < 8) return mostrarMensagem(aviso, 'A senha precisa ter pelo menos 8 caracteres.');
  definirOcupado(botao, true, 'Salvar senha');
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) {
    mostrarMensagem(aviso, traduzirErro(error));
    definirOcupado(botao, false, 'Salvar senha');
    return;
  }
  await supabase.auth.signOut();
  mostrarMensagem(aviso, 'Senha alterada! Redirecionando para o login…', 'sucesso');
  setTimeout(() => location.replace('login.html'), 1500);
});
