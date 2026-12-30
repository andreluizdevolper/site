const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const brl = n => Number(n).toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
const price = p => Number(p.promo_price ?? p.price);
const CART_ICON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 3h3l3 12h10l3-8H6M9 20h.01M17 20h.01"/></svg>';
const DEMO = SUPABASE_URL.includes('SEU-PROJETO');
const CATS = ['Whey Protein','Creatina','Pré-treino','Hipercalóricos','Vitaminas','Aminoácidos','Barras de proteína','Acessórios fitness'];
const COLORS = ['#4a5d32','#2e3b24','#6b7f3a','#3d4f37','#8a8f4a','#566b4f','#6e5a3a','#38423a'];
function art(id) {
  const c = COLORS[id - 1] || COLORS[0], name = (CATS[id - 1] || '').split(' ')[0];
  const shape = id == 7 ? `<rect x="20" y="70" width="160" height="70" rx="8" fill="${c}"/>`
    : id == 8 ? `<rect x="80" y="18" width="40" height="24" rx="4" fill="#111"/><rect x="60" y="40" width="80" height="142" rx="16" fill="${c}"/>`
    : `<rect x="55" y="22" width="90" height="28" rx="5" fill="#111"/><rect x="40" y="46" width="120" height="136" rx="18" fill="${c}"/>`;
  return `<svg class="art" viewBox="0 0 200 200" aria-hidden="true"><ellipse cx="100" cy="186" rx="70" ry="7" opacity=".15"/>${shape}<rect x="68" y="56" width="13" height="112" rx="6" fill="#fff" opacity=".18"/><g fill="#fff" text-anchor="middle" font-family="Archivo,sans-serif" font-weight="800"><text x="100" y="100" font-size="22">TWOFIT</text><text x="100" y="124" font-size="14">${name}</text></g></svg>`;
}
const SEED = [[1,'Whey Concentrado Baunilha','900 g',149.9,129.9,4.7,40],[2,'Creatina Monohidratada','300 g',99.9,null,4.9,60],[3,'Pré-treino Frutas','300 g',119.9,99.9,4.4,18],[4,'Hipercalórico Chocolate','3 kg',139.9,null,4.3,9],[5,'Multivitamínico','60 cápsulas',59.9,null,4.6,15],[6,'BCAA 2:1:1','200 g',79.9,69.9,4.2,11],[7,'Barra de Proteína','12 un',89.9,null,4.5,22],[8,'Coqueteleira','600 ml',34.9,null,4.8,30]]
  .map(([category_id,name,size,price,promo_price,rating,sold]) => ({id: category_id, category_id, name, size, price, promo_price, rating, sold, stock: 20, brand: 'Marca Demo', description: 'Produto de demonstração'}));
let favs = JSON.parse(localStorage.getItem('twofit_fav') || '[]'), goal = '';
let products = [], cart = JSON.parse(localStorage.getItem('twofit_cart') || '{}'), user = null, coupon = null;
function toast(m) { const t = $('#toast'); ($('#modal').open ? $('#modal') : document.body).append(t); t.textContent = m; clearTimeout(t.timer); t.timer = setTimeout(() => t.textContent = '', 6000); }
function open(html) { $('#body').innerHTML = html; if (!$('#modal').open) $('#modal').showModal(); }
const img = p => p.image_url ? `<img loading="lazy" src="${esc(p.image_url)}" alt="${esc(p.name)}">` : art(p.category_id);
const card = p => `<article class="card">${p.promo_price ? `<em class="off">-${Math.round((1 - p.promo_price / p.price) * 100)}%</em>` : ''}<button class="fav" data-fav="${p.id}" aria-label="Favoritar" aria-pressed="${favs.includes(p.id)}">${favs.includes(p.id) ? '♥' : '♡'}</button>${img(p)}<h3>${esc(p.name)}</h3><small>${esc(p.brand)}, ${esc(p.size)}</small>
<span class="desc">${esc(p.description)}</span><span>${p.rating ? '★ ' + p.rating : 'Sem avaliações'}</span><span>${p.promo_price ? `<s>${brl(p.price)}</s> ` : ''}<b>${brl(price(p))}</b></span>
<small>${p.stock ? p.stock + ' em estoque' : 'Esgotado'}</small><button data-detail="${p.id}">Ver detalhes</button><button class="primary" data-add="${p.id}" ${p.stock ? '' : 'disabled'} aria-label="Adicionar ao carrinho">${CART_ICON} Adicionar</button></article>`;

function render() {
  const q = $('#search').value.toLowerCase(), c = $('#cat').value, b = $('#brand').value, m = $('#max').value;
  const list = products.filter(p => (p.name + p.brand).toLowerCase().includes(q) && (!c || p.category_id == c) && (!b || p.brand === b) && (!m || price(p) <= m) && (!goal || goal.split(',').includes(String(p.category_id))) && (!$('#onlyFav').checked || favs.includes(p.id)))
    .sort((x, y) => $('#sort').value === 'price' ? price(x) - price(y) : y.sold - x.sold);
  $('#all').innerHTML = list.map(card).join('');
  $('#status').textContent = list.length ? '' : 'Nenhum produto com esses filtros.';
}
async function load() {
  const [p, c] = DEMO ? [{data: SEED}, {data: CATS.map((name, i) => ({id: i + 1, name}))}] : await Promise.all([db.from('products').select('*').eq('active', true), db.from('categories').select('*').order('id')]);
  $('#demo').hidden = !DEMO;
  if (p.error || c.error) return $('#status').textContent = 'Não foi possível carregar. Confira o config.js e o schema.sql.';
  products = p.data;
  const opt = (v, t) => `<option value="${esc(v)}">${esc(t)}</option>`;
  const keep = [$('#cat').value, $('#brand').value];
  $('#cat').innerHTML = opt('', 'Todas as categorias') + c.data.map(x => opt(x.id, x.name)).join('');
  $('#brand').innerHTML = opt('', 'Todas as marcas') + [...new Set(products.map(x => x.brand))].map(x => opt(x, x)).join('');
  [$('#cat').value, $('#brand').value] = keep;
  $('#best').innerHTML = [...products].sort((a, b) => b.sold - a.sold).slice(0, 4).map(card).join('');
  $('#offers').innerHTML = products.filter(x => x.promo_price).map(card).join('');
  $('#cats').innerHTML = c.data.map(x => `<button data-cat="${x.id}">${art(x.id)}<span>${esc(x.name)}</span></button>`).join('');
  render(); save();
}
function save() {
  localStorage.setItem('twofit_cart', JSON.stringify(cart));
  const n = Object.values(cart).reduce((a, b) => a + b, 0);
  document.querySelectorAll('.count').forEach(x => x.textContent = n);
}
function setQty(id, q) {
  const p = products.find(x => x.id == id);
  if (!p || q < 1) delete cart[id]; else cart[id] = Math.min(q, p.stock);
  if (cart[id] === 0) delete cart[id];
  save();
}
function showCart() {
  const items = products.filter(p => cart[p.id]), sub = items.reduce((s, p) => s + price(p) * cart[p.id], 0);
  const total = sub * (1 - (coupon?.percent || 0) / 100);
  open(`<h2>Carrinho</h2>${items.map(p => `<div class="row"><span>${esc(p.name)}<br><small>${brl(price(p))} cada, ${brl(price(p) * cart[p.id])}</small></span>
  <span><button data-q="${p.id}" data-d="-1" aria-label="Diminuir">−</button> ${cart[p.id]} <button data-q="${p.id}" data-d="1" aria-label="Aumentar">+</button> <button data-q="${p.id}" data-d="0">Remover</button></span></div>`).join('') || '<p>Seu carrinho está vazio.</p>'}
  <div class="row"><input id="code" placeholder="Cupom" value="${esc(coupon?.code)}"><button id="apply">Aplicar</button></div>
  <p>Subtotal: ${brl(sub)}<br><b>Total: ${brl(total)}</b></p><div class="row"><button id="keep">Continuar comprando</button><button class="primary" id="buy" ${items.length ? '' : 'disabled'}>Finalizar pedido</button></div>`);
}
const field = (n, label, type = 'text', v = '') => `<label>${label}<br><input name="${n}" type="${type}" value="${esc(v)}" required style="width:100%"></label>`;
function authForm(mode) {
  const signup = mode === 'signup', reset = mode === 'reset';
  open(`<h2>${signup ? 'Criar conta' : reset ? 'Recuperar senha' : 'Entrar'}</h2><form data-mode="${mode}">
  ${signup ? field('name', 'Nome completo') + field('cpf', 'CPF') + field('phone', 'Telefone com DDD', 'tel') + field('birth', 'Data de nascimento', 'date') : ''}
  ${field('email', 'E-mail', 'email')}${reset ? '' : field('password', 'Senha', 'password')}${signup ? field('confirm', 'Confirme a senha', 'password') : ''}
  <button class="primary">${signup ? 'Criar conta' : reset ? 'Enviar link' : 'Entrar'}</button></form>
  <p>${mode === 'login' ? '<button data-auth="signup">Criar conta</button> <button data-auth="reset">Esqueci a senha</button>' : '<button data-auth="login">Já tenho conta</button>'}</p>`);
}
function cpfOk(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  return [9, 10].every(n => [...c.slice(0, n)].reduce((s, d, i) => s + d * (n + 1 - i), 0) * 10 % 11 % 10 == c[n]);
}
const strong = s => s.length >= 8 && /[a-z]/.test(s) && /[A-Z]/.test(s) && /\d/.test(s);
async function submit(e) {
  e.preventDefault();
  const f = e.target, mode = f.dataset.mode, d = Object.fromEntries(new FormData(f)), btn = f.querySelector('button');
  if (mode === 'signup') {
    d.cpf = d.cpf.replace(/\D/g, ''); d.phone = d.phone.replace(/\D/g, '');
    const err = !cpfOk(d.cpf) ? 'CPF inválido.' : !/^\d{10,11}$/.test(d.phone) ? 'Telefone inválido.' : !strong(d.password) ? 'A senha precisa de 8 caracteres, maiúscula, minúscula e número.' : d.password !== d.confirm ? 'As senhas não conferem.' : '';
    if (err) return toast(err);
  }
  if (mode === 'newpass' && !strong(d.password)) return toast('Use 8 caracteres, maiúscula, minúscula e número.');
  btn.disabled = true;
  const back = location.origin + location.pathname;
  const r = mode === 'signup' ? await db.auth.signUp({email: d.email, password: d.password, options: {emailRedirectTo: back, data: {name: d.name.trim(), cpf: d.cpf, phone: d.phone, birth: d.birth}}})
    : mode === 'reset' ? await db.auth.resetPasswordForEmail(d.email, {redirectTo: back})
    : mode === 'newpass' ? await db.auth.updateUser({password: d.password})
    : await db.auth.signInWithPassword({email: d.email, password: d.password});
  btn.disabled = false;
  if (r.error) return toast(mode === 'signup' ? 'Cadastro recusado. Confira os dados; o CPF pode já estar em uso.' : mode === 'login' ? 'E-mail ou senha incorretos, ou e-mail não confirmado.' : 'Não foi possível concluir. Tente novamente.');
  if (mode === 'signup' && r.data.user.identities?.length === 0) return toast('Este e-mail já está cadastrado.');
  $('#modal').close();
  toast({signup: 'Confirme o cadastro pelo link enviado ao seu e-mail.', reset: 'Se o e-mail existir, o link chegará em instantes.', newpass: 'Senha alterada.', login: 'Você entrou.'}[mode]);
}
async function account() {
  const [p, o] = await Promise.all([db.from('profiles').select('*').eq('id', user.id).single(), db.from('orders').select('*').eq('user_id', user.id).order('id', {ascending: false})]);
  if (p.error || o.error) return toast('Não foi possível abrir sua conta.');
  open(`<h2>Minha conta</h2><form id="profile">${field('name', 'Nome completo', 'text', p.data.name)}${field('phone', 'Telefone', 'tel', p.data.phone)}<button class="primary">Salvar dados</button></form>
  <h3>Pedidos</h3>${o.data.map(x => `<p>#${x.id}: ${brl(x.total)}, ${esc(x.status)}</p>`).join('') || '<p>Nenhum pedido ainda.</p>'}<button id="logout">Sair</button>`);
}
document.addEventListener('submit', async e => {
  if (e.target.id !== 'profile') return submit(e);
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  const {error} = await db.from('profiles').update({name: d.name.trim(), phone: d.phone.replace(/\D/g, '')}).eq('id', user.id);
  if (!error) await db.auth.updateUser({data: {name: d.name.trim()}});
  toast(error ? 'Confira o telefone e tente novamente.' : 'Dados salvos.');
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (DEMO && t.id === 'userBtn') return location.href = 'cadastro.html';
  if (t.id === 'tabCart') return $('#cartBtn').click();
  if (DEMO && ( t.id === 'buy' || t.id === 'apply')) return toast('Disponível depois de conectar o Supabase.');
  if (d.fav) { const id = +d.fav; favs = favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id]; localStorage.setItem('twofit_fav', JSON.stringify(favs)); return load(); }
  if (d.cat || d.goal !== undefined) { $('#cat').value = d.cat || ''; goal = d.goal || ''; render(); return $('#loja').scrollIntoView(); }
  if (d.add) { setQty(d.add, (cart[d.add] || 0) + 1); toast('Produto adicionado ao carrinho.'); }
  else if (d.detail) { const p = products.find(x => x.id == d.detail); open(`${img(p).replace('<img', '<img style="max-width:100%"')}<h2>${esc(p.name)}</h2><p>${esc(p.brand)}, ${esc(p.size)}</p><p>${esc(p.description)}</p><p><b>${brl(price(p))}</b></p><button class="primary" data-add="${p.id}" ${p.stock ? '' : 'disabled'}>Adicionar ao carrinho</button>`); }
  else if (d.q) { setQty(d.q, +d.d ? cart[d.q] + +d.d : 0); showCart(); }
  else if (d.auth === 'signup') location.href = 'cadastro.html';
  else if (d.auth) authForm(d.auth);
  else if (t.classList.contains('close') || t.id === 'keep') $('#modal').close();
  else if (t.id === 'cartBtn') showCart();
  else if (t.id === 'userBtn') user ? account() : authForm('login');
  else if (t.id === 'logout') { await db.auth.signOut(); $('#modal').close(); toast('Você saiu.'); }
  else if (t.id === 'apply') {
    const code = $('#code').value.trim().toUpperCase(), {data} = await db.rpc('coupon_percent', {c: code});
    coupon = data ? {code, percent: data} : null; showCart(); toast(data ? 'Cupom aplicado.' : 'Cupom inválido.');
  } else if (t.id === 'buy') {
    if (!user) return authForm('login');
    t.disabled = true;
    const {data, error} = await db.rpc('place_order', {items: Object.entries(cart).map(([id, qty]) => ({id: +id, qty})), coupon_code: coupon?.code ?? null});
    if (error) { t.disabled = false; return toast(error.message); }
    cart = {}; coupon = null; save(); $('#modal').close(); toast(`Pedido #${data} registrado, aguardando pagamento.`); load();
  }
});
$('#cat').addEventListener('input', () => goal = '');
['onlyFav', 'search', 'cat', 'brand', 'max', 'sort'].forEach(id => $('#' + id).addEventListener('input', render));
db.auth.onAuthStateChange((event, session) => {
  user = session?.user ?? null; const first = (user?.user_metadata?.name || '').trim().split(' ')[0];
  $('#uname').textContent = user ? first || 'Minha conta' : 'Entrar';
  $('#hello').textContent = first ? `Olá, ${first}! Bom treino.` : ''; $('#hello').hidden = !first;
  if (event === 'PASSWORD_RECOVERY') open(`<h2>Nova senha</h2><form data-mode="newpass">${field('password', 'Senha', 'password')}<button class="primary">Salvar senha</button></form>`);
});
const SLIDES = [['Seu treino pede constância. A gente cuida do suporte.','Suplementos para rotina, desempenho e recuperação.',[2,1,3]],
  ['Energia para começar o treino.','Conheça os pré-treinos e a creatina.',[8,3,2]], ['Rotina cuidada dentro e fora da academia.','Vitaminas, aminoácidos e lanches práticos.',[6,5,7]]];
let slide = 0;
function showSlide() { const [t, s, ids] = SLIDES[slide++ % SLIDES.length]; $('#slogan').textContent = t; $('#sub').textContent = s; $('#stage').innerHTML = ids.map(art).join(''); }
showSlide(); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(showSlide, 6000);
save(); load();