// Funções pequenas de interface reutilizadas em várias telas.

export function mostrarMensagem(elemento, texto, tipo = 'erro') {
  elemento.textContent = texto;           // textContent (não innerHTML) evita XSS
  elemento.className = 'mensagem ' + tipo; // 'erro' ou 'sucesso'
  elemento.hidden = false;
}

export function esconderMensagem(elemento) {
  elemento.hidden = true;
}

export function ligarOlho(botao, campoSenha) {
  botao.addEventListener('click', () => {
    const vaiMostrar = campoSenha.type === 'password';
    campoSenha.type = vaiMostrar ? 'text' : 'password';
    botao.textContent = vaiMostrar ? '🙈' : '👁';
    botao.setAttribute('aria-label', vaiMostrar ? 'Esconder senha' : 'Mostrar senha');
  });
}

export function definirOcupado(botao, ocupado, textoNormal) {
  botao.disabled = ocupado;
  botao.textContent = ocupado ? 'Aguarde…' : textoNormal;
}

export function formatarDuracao(segundos) {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = segundos % 60;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${s} s`;
  return `${s} s`;
}
