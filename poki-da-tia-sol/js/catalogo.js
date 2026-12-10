// Categorias e validações compartilhadas pela vitrine e pelo painel de jogos.
export const CATEGORIAS = [
  { nome: 'Tabuada',                 emoji: '✖️', cor: 'linear-gradient(135deg,#7dd3fc,#38bdf8)' },
  { nome: 'Adição e subtração',      emoji: '➕', cor: 'linear-gradient(135deg,#86efac,#22c55e)' },
  { nome: 'Multiplicação e divisão', emoji: '➗', cor: 'linear-gradient(135deg,#c4b5fd,#8b5cf6)' },
  { nome: 'Frações',                 emoji: '🍕', cor: 'linear-gradient(135deg,#fde68a,#fbbf24)' },
  { nome: 'Equações',                emoji: '🟰', cor: 'linear-gradient(135deg,#d8b4fe,#a855f7)' },
  { nome: 'Geometria',               emoji: '🔺', cor: 'linear-gradient(135deg,#5eead4,#14b8a6)' },
  { nome: 'Raciocínio lógico',       emoji: '🧩', cor: 'linear-gradient(135deg,#fda4af,#f43f85)' },
  { nome: 'Desafios matemáticos',    emoji: '🏆', cor: 'linear-gradient(135deg,#fdba74,#f97316)' },
];

export function infoCategoria(nome) {
  return CATEGORIAS.find((c) => c.nome === nome) || CATEGORIAS[0];
}

// Mesmas regras do banco (games_caminho_valido / games_imagem_valida).
export function caminhoValido(caminho) {
  return /^(jogos\/[A-Za-z0-9_./-]+|https:\/\/[^ ]+)$/.test(caminho) && !caminho.includes('..');
}
export function imagemValida(imagem) {
  return !imagem || (/^(img\/[A-Za-z0-9_./-]+|https:\/\/[^ ]+)$/.test(imagem) && !imagem.includes('..'));
}
