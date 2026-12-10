// Opcional, mas recomendado: coloque este arquivo em cada jogo para avisar a plataforma
// que o aluno está jogando de verdade (mexendo o mouse, tocando ou digitando).
// Uso, dentro do index.html do jogo:   <script src="../poki-atividade.js"></script>
(function () {
  var ultimo = 0;
  function avisar() {
    var agora = Date.now();
    if (agora - ultimo < 5000) return; // no máximo 1 aviso a cada 5 s
    ultimo = agora;
    try { parent.postMessage({ tipo: 'poki-atividade' }, '*'); } catch (e) {}
  }
  ['pointerdown', 'keydown', 'touchstart', 'mousemove'].forEach(function (n) {
    document.addEventListener(n, avisar, { passive: true });
  });
})();
