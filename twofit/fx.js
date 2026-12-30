const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
$('#marquee').innerHTML = CATS.map(c => `${c} ✦ `).join('').repeat(4);

// partículas do banner
const cv = $('#dust'), cx = cv.getContext('2d');
const dots = Array.from({length: 55}, () => ({x: Math.random(), y: Math.random(), r: Math.random() * 2 + .5, v: Math.random() * .0008 + .0002}));
function draw() {
  if (cv.width !== cv.clientWidth || cv.height !== cv.clientHeight) { cv.width = cv.clientWidth; cv.height = cv.clientHeight; }
  cx.clearRect(0, 0, cv.width, cv.height); cx.fillStyle = '#cfe07a80';
  for (const d of dots) { d.y = (d.y - d.v + 1) % 1; cx.beginPath(); cx.arc(d.x * cv.width, d.y * cv.height, d.r, 0, 7); cx.fill(); }
  if (!still) requestAnimationFrame(draw);
}
draw();

if (!still) {
  const io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && e.target.classList.add('on')), {threshold: .05});
  document.querySelectorAll('main section:not(.hero)').forEach(s => { s.classList.add('reveal'); io.observe(s); });
  document.addEventListener('mousemove', e => {
    $('.stage').style.setProperty('--x', (e.clientX / innerWidth - .5) * 30 + 'px');
    $('.stage').style.setProperty('--y', (e.clientY / innerHeight - .5) * 20 + 'px');
    const c = e.target.closest('.card'); if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.transform = `perspective(800px) rotateY(${((e.clientX - r.left) / r.width - .5) * 8}deg) rotateX(${(.5 - (e.clientY - r.top) / r.height) * 8}deg)`;
  });
  document.addEventListener('mouseout', e => { const c = e.target.closest('.card'); if (c && !c.contains(e.relatedTarget)) c.style.transform = ''; });
}
addEventListener('scroll', () => $('#bar').style.width = scrollY / (document.body.scrollHeight - innerHeight) * 100 + '%');
$('#up').onclick = () => scrollTo({top: 0, behavior: 'smooth'});
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.id === 'cartBtn') $('#modal').classList.add('drawer');
  else if (t.id === 'userBtn' || t.dataset.detail) $('#modal').classList.remove('drawer');
}, true);

// monte sua rotina
const GOALS = {'Ganhar massa': [1, 2, 4], 'Ter mais energia': [3, 2, 7], 'Cuidar do bem-estar': [5, 6, 7]};
let pick = '';
const ask = (q, opts, key) => $('#finder').innerHTML = `<h3>${q}</h3>` + opts.map(o => `<button data-${key}="${o}">${o}</button>`).join('');
const start = () => ask('Qual é o seu foco agora?', Object.keys(GOALS), 'focus');
$('#finder').addEventListener('click', e => {
  const d = e.target.dataset;
  if (d.focus) { pick = d.focus; ask('Quanto quer investir por item?', ['Até R$ 100', 'Sem limite'], 'budget'); }
  else if (d.budget) {
    const list = products.filter(p => GOALS[pick].includes(p.category_id) && p.stock && (d.budget === 'Sem limite' || price(p) <= 100)).slice(0, 3);
    $('#finder').innerHTML = `<div class="grid">${list.map(card).join('') || '<p>Nenhum produto nessa faixa.</p>'}</div><button data-again="1">Refazer</button>`;
  } else if (d.again) start();
});
start();
