// Exportação de CSV feita no navegador do professor (nada é enviado a terceiros).
// Separador ";" e BOM UTF-8: abre direto no Excel em português, com acentos corretos.

// Proteção contra "injeção de fórmula": células que começam com = + - @ viram texto.
export function celulaCsv(valor) {
  let t = valor === null || valor === undefined ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
  if (/[";\n\r]/.test(t)) t = '"' + t.replace(/"/g, '""') + '"';
  return t;
}

export function baixarCsv(nomeArquivo, cabecalhos, linhas) {
  const texto = [cabecalhos, ...linhas].map((l) => l.map(celulaCsv).join(';')).join('\r\n');
  const blob = new Blob(['\uFEFF' + texto], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nomeArquivo;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function hhmmss(segundos) {
  const s = Math.max(0, Math.round(Number(segundos) || 0));
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

export function dataHoje() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
