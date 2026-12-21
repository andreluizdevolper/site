/* =====================================================
   NOSSOS MOMENTOS | Galeria de Fotos (JavaScript puro)
   Sumário:
   1. Configuração e dados     2. Utilitários
   3. Cartão de foto           4. Renderização das galerias
   5. Filtros e pesquisa       6. Favoritos
   7. Lightbox                 8. Carrossel
   9. Envio e remoção de fotos 10. Compartilhar e avisos
   11. Inicialização
   ===================================================== */
"use strict";

/* ---------- 1. Configuração e dados ---------- */
const CATEGORIES = ["Lazer", "Viagens", "MEPT", "Momentos nossos"];
const TOTAL_PHOTOS = 230;          
const EXTENSION = "jpg";           
const PAGE_SIZE = { grid: 24, masonry: 20 };
const COUPLE_START = "2025-11-21"; 

const basePhotos = Array.from({ length: TOTAL_PHOTOS }, (_, i) => {
  const n = i + 1;
  return {
    id: `foto${n}`,
    n,
    title: "", // Removida a string "fotoX" para manter limpo
    category: "",
    src: `img/foto${n}.${EXTENSION}`,
    user: false
  };
});

const spread = (count, offset = 0) =>
  Array.from({ length: count }, (_, i) => basePhotos[(offset + Math.floor((i * basePhotos.length) / count)) % basePhotos.length]).filter(Boolean);

const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } }
};
let userPhotos = store.get("lumina:user", []);
let favs = new Set(store.get("lumina:favs", []));
let catMap = store.get("lumina:cats", {});   
basePhotos.forEach((p) => { p.category = catMap[p.id] || ""; });

const NO_CATEGORY = "__sem";   
const state = { category: "Todas", query: "", gridLimit: PAGE_SIZE.grid, masonryLimit: PAGE_SIZE.masonry };

/* ---------- 2. Utilitários ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const allPhotos = () => [...userPhotos, ...basePhotos];
const normalize = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function el(tag, className = "", text = "") {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function placeholder(photo) {
  const heights = [600, 800, 700, 900, 520, 760];
  const h = heights[(photo.n || 0) % heights.length];
  const hue = 20 + CATEGORIES.indexOf(photo.category) * 3;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='${h}'>
    <defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>
      <stop offset='0' stop-color='hsl(${hue},35%,36%)'/><stop offset='1' stop-color='hsl(${hue + 8},40%,18%)'/>
    </linearGradient></defs>
    <rect width='100%' height='100%' fill='url(#g)'/>
  </svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

function setImage(img, photo) {
  img.onerror = () => { img.onerror = null; img.src = placeholder(photo); };
  img.src = photo.src;
}

function addSwipe(target, onLeft, onRight) {
  let startX = null;
  target.addEventListener("touchstart", (e) => { startX = e.touches[0].clientX; }, { passive: true });
  target.addEventListener("touchend", (e) => {
    if (startX === null) return;
    const dx = e.changedTouches[0].clientX - startX;
    startX = null;
    if (Math.abs(dx) > 50) (dx < 0 ? onLeft : onRight)();
  });
}

/* ---------- 3. Cartão de foto ---------- */
function iconButton(label, icon, handler, extraClass = "") {
  const btn = el("button", `icon-btn ${extraClass}`, icon);
  btn.type = "button";
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.addEventListener("click", (e) => { e.stopPropagation(); handler(); });
  return btn;
}

function paintFav(btn, id) {
  const on = favs.has(id);
  btn.classList.toggle("is-active", on);
  btn.textContent = on ? "\u2665" : "\u2661";
  btn.title = on ? "Remover dos favoritos" : "Favoritar";
}

function categorySelect(photo) {
  const sel = el("select", "card-cat");
  sel.dataset.id = photo.id;
  sel.title = "O que é esta foto?";
  sel.setAttribute("aria-label", "Categoria da foto");
  sel.add(new Option("Sem categoria", ""));
  CATEGORIES.forEach((cat) => sel.add(new Option(cat, cat)));
  sel.value = photo.category;
  sel.addEventListener("click", (e) => e.stopPropagation());
  sel.addEventListener("change", () => setPhotoCategory(photo, sel.value));
  return sel;
}

function createCard(photo, list) {
  const card = el("figure", "photo-card");
  const img = el("img");
  img.alt = photo.title || "Foto de André & Maria Gabriela";
  img.loading = "lazy";
  setImage(img, photo);

  // Overlay oculto por padrão (aparece no hover em desktop, invisível em mobile)
  const overlay = el("figcaption", "photo-card__overlay");
  
  const row = el("div", "photo-card__row");
  const info = el("div", "photo-card__info");
  if (photo.category) {
    info.append(el("span", "photo-card__cat-badge", photo.category));
  }
  
  const actions = el("div", "photo-card__actions");
  const favBtn = iconButton("Favoritar", "\u2661", () => toggleFav(photo.id), "fav-btn");
  favBtn.dataset.fav = photo.id;
  paintFav(favBtn, photo.id);
  actions.append(favBtn, iconButton("Compartilhar", "\u2197", () => sharePhoto(photo)));
  if (photo.user) actions.append(iconButton("Remover foto", "\u{1F5D1}", () => removeUserPhoto(photo.id)));

  row.append(info, actions);
  overlay.append(row, categorySelect(photo));
  card.append(img, overlay);
  
  card.addEventListener("click", () => openLightbox(list, list.indexOf(photo)));
  return card;
}

/* ---------- 4. Renderização das galerias ---------- */
function fill(container, photos, limit = photos.length) {
  container.replaceChildren(...photos.slice(0, limit).map((p) => createCard(p, photos)));
}

function getFiltered() {
  const q = normalize(state.query.trim());
  return allPhotos().filter((p) =>
    (state.category === "Todas" || (state.category === NO_CATEGORY ? !p.category : p.category === state.category)) &&
    (!q || normalize(`${p.title || ""} ${p.category}`).includes(q))
  );
}

function renderGrid() {
  const list = getFiltered();
  const shown = Math.min(state.gridLimit, list.length);
  fill($("#galleryGrid"), list, state.gridLimit);
  const where = state.category === "Todas" ? "" : state.category === NO_CATEGORY ? " sem categoria" : ` em ${state.category}`;
  $("#galleryCounter").textContent = list.length
    ? `Mostrando ${shown} de ${list.length} ${list.length === 1 ? "foto" : "fotos"}${where}`
    : `Nenhuma foto${where}`;
  $("#clearCategory").hidden = state.category === "Todas";
  $("#galleryEmpty").hidden = list.length > 0;
  $("#loadMoreGrid").hidden = shown >= list.length;
}

function renderMasonry() {
  const mixed = [...userPhotos, ...basePhotos.slice().sort((a, b) => ((a.n * 53) % 231) - ((b.n * 53) % 231))];
  fill($("#masonryGallery"), mixed, state.masonryLimit);
  $("#loadMoreMasonry").hidden = state.masonryLimit >= mixed.length;
}

function renderRecent() {
  const recent = [...userPhotos, ...basePhotos.slice().reverse()].slice(0, 12);
  fill($("#recentGallery"), recent);
}

function renderFavorites() {
  const list = allPhotos().filter((p) => favs.has(p.id));
  fill($("#favoritesGallery"), list);
  $("#favoritesEmpty").hidden = list.length > 0;
  $("#favoritesCounter").textContent = list.length
    ? `${list.length} ${list.length === 1 ? "foto guardada" : "fotos guardadas"} com carinho.`
    : "Ainda não tem nenhuma. Toque no coração de uma foto.";
  $("#favCount").textContent = list.length;
  $("#statFavs").textContent = list.length;
}

function renderCategories() {
  $$(".category-card").forEach((card) => {
    const items = allPhotos().filter((p) => p.category === card.dataset.cat);
    $("span", card).textContent = `${items.length} ${items.length === 1 ? "foto" : "fotos"}`;
    setImage($("img", card), items[0] || basePhotos[Number(card.dataset.foto) - 1] || basePhotos[0]);
  });
}

function initCategoryCards() {
  $$(".category-card").forEach((card) => {
    card.addEventListener("click", () => {
      const cat = card.dataset.cat;
      setCategory(state.category === cat ? "Todas" : cat);   
      if (state.category !== "Todas") $("#galeria").scrollIntoView();
    });
  });
}

function renderStatic() {
  fill($("#featuredGrid"), spread(5, 4));
  fill($("#horizontalGallery"), spread(24, 2));
}

function renderAll() {
  renderCategories();
  renderGrid();
  renderMasonry();
  renderRecent();
  renderFavorites();
  $("#statTotal").textContent = allPhotos().length;
}

/* ---------- 5. Filtros e pesquisa ---------- */
function setCategory(cat) {
  state.category = cat;
  state.gridLimit = PAGE_SIZE.grid;
  $$(".category-card").forEach((c) => c.classList.toggle("is-active", c.dataset.cat === cat));
  $("#filterCategory").value = cat;
  renderGrid();
}

function setQuery(value, source) {
  state.query = value;
  state.gridLimit = PAGE_SIZE.grid;
  if (source !== "gallery") $("#gallerySearch").value = value;
  if (source !== "hero") $("#heroSearch").value = value;
  renderGrid();
}

/* ---------- 6. Favoritos ---------- */
function toggleFav(id) {
  const adding = !favs.has(id);
  adding ? favs.add(id) : favs.delete(id);
  store.set("lumina:favs", [...favs]);
  $$("[data-fav]").forEach((btn) => paintFav(btn, btn.dataset.fav));
  renderFavorites();
  toast(adding ? "Ficou nas favoritas" : "Saiu das favoritas");
}

/* ---------- 7. Lightbox ---------- */
const lb = {
  box: $("#lightbox"), img: $("#lbImage"), caption: $("#lbCaption"), count: $("#lbCount"),
  fav: $("#lbFav"), del: $("#lbDelete"), cat: $("#lbCategory"), list: [], index: 0
};

function openLightbox(list, index) {
  lb.list = list;
  lb.index = index;
  showLightbox();
  lb.box.classList.add("is-open");
  document.body.classList.add("no-scroll");
}

function closeLightbox() {
  lb.box.classList.remove("is-open");
  document.body.classList.remove("no-scroll");
}

function showLightbox() {
  const photo = lb.list[lb.index];
  lb.img.style.opacity = 0;
  lb.img.onload = () => { lb.img.style.opacity = 1; };
  lb.img.onerror = () => { lb.img.onerror = null; lb.img.src = placeholder(photo); };
  lb.img.src = photo.src;
  lb.img.alt = photo.title || "Foto de André & Maria Gabriela";
  lb.caption.textContent = photo.category ? `Categoria: ${photo.category}` : "Nosso Momento";
  lb.cat.value = photo.category;
  lb.count.textContent = `${lb.index + 1} de ${lb.list.length}`;
  lb.fav.dataset.fav = photo.id;
  paintFav(lb.fav, photo.id);
  lb.del.hidden = !photo.user;
}

function stepLightbox(dir) {
  lb.index = (lb.index + dir + lb.list.length) % lb.list.length;
  showLightbox();
}

function initLightbox() {
  $("#lbClose").addEventListener("click", closeLightbox);
  $("#lbPrev").addEventListener("click", () => stepLightbox(-1));
  $("#lbNext").addEventListener("click", () => stepLightbox(1));
  lb.fav.addEventListener("click", () => toggleFav(lb.list[lb.index].id));
  $("#lbShare").addEventListener("click", () => sharePhoto(lb.list[lb.index]));
  lb.cat.addEventListener("change", () => setPhotoCategory(lb.list[lb.index], lb.cat.value));
  lb.del.addEventListener("click", () => removeUserPhoto(lb.list[lb.index].id));
  
  lb.box.addEventListener("click", (e) => { if (e.target === lb.box) closeLightbox(); });
  addSwipe($("#lbStage"), () => stepLightbox(1), () => stepLightbox(-1));
  document.addEventListener("keydown", (e) => {
    if (!lb.box.classList.contains("is-open")) return;
    if (e.key === "Escape") closeLightbox();
    if (e.key === "ArrowLeft") stepLightbox(-1);
    if (e.key === "ArrowRight") stepLightbox(1);
    if (/^[1-4]$/.test(e.key) && e.target.tagName !== "SELECT") setPhotoCategory(lb.list[lb.index], CATEGORIES[Number(e.key) - 1]);
  });
}

function setPhotoCategory(photo, cat) {
  photo.category = cat;
  if (photo.user) {
    store.set("lumina:user", userPhotos);
  } else {
    if (cat) catMap[photo.id] = cat; else delete catMap[photo.id];
    store.set("lumina:cats", catMap);
  }
  if (lb.list[lb.index] === photo) {
    lb.cat.value = cat;
    lb.caption.textContent = cat ? `Categoria: ${cat}` : "Nosso Momento";
  }
  $$("select.card-cat").forEach((sel) => { if (sel.dataset.id === photo.id) sel.value = cat; });
  renderCategories();
  if (state.category !== "Todas") renderGrid();
  toast(cat ? `Marcada como ${cat}` : "Categoria removida");
}

/* ---------- 8. Carrossel ---------- */
function initCarousel() {
  // Coloque aqui os IDs das fotos que você quer no carrossel, na ordem desejada
  const carouselIds = ["foto1", "foto2", "foto19", "foto37", "foto64"];
  const slides = carouselIds
    .map((id) => allPhotos().find((p) => p.id === id))
    .filter(Boolean);

  if (!slides.length) return;

  const root = $("#carousel"), track = $("#carouselTrack"), dotsBox = $("#carouselDots");
  let index = 0, timer = null;

  track.replaceChildren();
  dotsBox.replaceChildren();

  slides.forEach((photo, i) => {
    const slide = el("div", "carousel__slide");
    const img = el("img");
    img.alt = photo.title || "Foto de André & Maria Gabriela";
    setImage(img, photo);
    const caption = el("div", "carousel__caption");
    caption.append(el("strong", "", "André & Maria Gabriela"));
    slide.append(img, caption);
    slide.addEventListener("click", () => openLightbox(slides, i));
    track.append(slide);

    const dot = el("button", "carousel__dot");
    dot.type = "button";
    dot.setAttribute("aria-label", `Ir para a foto ${i + 1}`);
    dot.addEventListener("click", () => { go(i); start(); });
    dotsBox.append(dot);
  });

  function go(i) {
    index = (i + slides.length) % slides.length;
    track.style.transform = `translateX(-${index * 100}%)`;
    $$(".carousel__dot").forEach((d, n) => d.classList.toggle("is-active", n === index));
  }
  const stop = () => clearInterval(timer);
  const start = () => { stop(); timer = setInterval(() => go(index + 1), 4500); };

  $("#carouselPrev").addEventListener("click", () => { go(index - 1); start(); });
  $("#carouselNext").addEventListener("click", () => { go(index + 1); start(); });
  root.addEventListener("mouseenter", stop);
  root.addEventListener("mouseleave", start);
  addSwipe(root, () => { go(index + 1); start(); }, () => { go(index - 1); start(); });

  go(0);
  start();
}

/* ---------- 9. Envio e remoção de fotos ---------- */
function resizeImage(file, max = 1000) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleFiles(files) {
  const images = [...files].filter((f) => f.type.startsWith("image/"));
  if (!images.length) { toast("Escolha arquivos de imagem (JPG, PNG ou WebP)"); return; }

  const category = $("#uploadCategory").value;
  for (const [i, file] of images.entries()) {
    try {
      const src = await resizeImage(file);
      userPhotos.unshift({
        id: `user-${Date.now()}-${i}`,
        title: "",
        category, src, user: true
      });
    } catch { toast(`Não foi possível ler "${file.name}"`); }
  }

  const saved = store.set("lumina:user", userPhotos);
  state.category = "Todas";
  state.query = "";
  $("#gallerySearch").value = "";
  $("#heroSearch").value = "";
  $$(".category-card").forEach((c) => c.classList.remove("is-active"));
  renderAll();
  toast(saved ? "Foto nova guardada no nosso álbum" : "Adicionada, mas o navegador não tem espaço para salvar");
  $("#galeria").scrollIntoView();
}

function removeUserPhoto(id) {
  if (!confirm("Remover esta foto da galeria?")) return;
  userPhotos = userPhotos.filter((p) => p.id !== id);
  favs.delete(id);
  store.set("lumina:user", userPhotos);
  store.set("lumina:favs", [...favs]);
  closeLightbox();
  renderAll();
  toast("Foto removida");
}

function initUpload() {
  const input = $("#fileInput"), zone = $("#dropzone");
  input.addEventListener("change", () => { handleFiles(input.files); input.value = ""; });
  ["dragenter", "dragover"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove("is-over"); }));
  zone.addEventListener("drop", (e) => handleFiles(e.dataTransfer.files));
}

/* ---------- 10. Compartilhar e avisos ---------- */
let toastTimer;
function toast(message) {
  const box = $("#toast");
  box.textContent = message;
  box.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("is-visible"), 2400);
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const area = el("textarea");
  area.value = text;
  document.body.append(area);
  area.select();
  document.execCommand("copy");
  area.remove();
  return Promise.resolve();
}

async function sharePhoto(photo) {
  const url = `${location.href.split("#")[0]}#${photo.id}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: "Nossos Momentos", text: `Olha essa foto nossa!`, url });
    } else {
      await copyText(url);
      toast("Link da foto copiado");
    }
  } catch (err) {
    if (err.name !== "AbortError") toast("Não foi possível compartilhar");
  }
}

/* ---------- 11. Inicialização ---------- */
function init() {
  const nav = $("#nav"), toggle = $("#menuToggle");
  toggle.addEventListener("click", () => {
    const open = nav.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", open);
  });
  $$("#nav a").forEach((a) => a.addEventListener("click", () => nav.classList.remove("is-open")));

  const header = $("#header");
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 40);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  $("#heroSearchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    setQuery($("#heroSearch").value, "hero");
    $("#galeria").scrollIntoView();
  });
  $("#heroSearch").addEventListener("input", (e) => setQuery(e.target.value, "hero"));
  $("#gallerySearch").addEventListener("input", (e) => setQuery(e.target.value, "gallery"));
  $("#clearFilters").addEventListener("click", () => { setQuery(""); setCategory("Todas"); });
  $("#clearCategory").addEventListener("click", () => setCategory("Todas"));
  $("#filterCategory").addEventListener("change", (e) => setCategory(e.target.value));

  $("#loadMoreGrid").addEventListener("click", () => { state.gridLimit += PAGE_SIZE.grid; renderGrid(); });
  $("#loadMoreMasonry").addEventListener("click", () => { state.masonryLimit += PAGE_SIZE.masonry; renderMasonry(); });

  const strip = $("#horizontalGallery");
  $("#scrollPrev").addEventListener("click", () => strip.scrollBy({ left: -strip.clientWidth * 0.8, behavior: "smooth" }));
  $("#scrollNext").addEventListener("click", () => strip.scrollBy({ left: strip.clientWidth * 0.8, behavior: "smooth" }));

  $("#year").textContent = new Date().getFullYear();

  setImage($("#heroPhoto"), basePhotos[0]);
  const days = Math.floor((Date.now() - new Date(`${COUPLE_START}T00:00:00`)) / 86400000);
  $("#statDays").textContent = Number.isFinite(days) ? Math.max(0, days) : 0;

  [initCategoryCards, initUpload, initLightbox, renderStatic, () => setCategory("Todas"), renderAll, initCarousel]
    .forEach((step) => { try { step(); } catch (err) { console.error("Erro ao iniciar:", err); } });

  const shared = location.hash.slice(1);
  const list = allPhotos();
  const index = list.findIndex((p) => p.id === shared);
  if (index >= 0) openLightbox(list, index);
}

document.addEventListener("DOMContentLoaded", init);