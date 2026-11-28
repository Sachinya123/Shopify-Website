// Maison Aura virtual boutique: wires the 3D world to the product panel,
// hotbar, labels and the Shopify cart.
import { World } from './world.js';
import { createCart, formatMoney } from './shop.js';

const FAMILIES = [
  { tags: ['woody', 'oud', 'oriental', 'leather'], name: 'Woody Oriental', liquid: '#6b3d1c', glow: '#d08a3c' },
  { tags: ['amber', 'sweet', 'vanilla', 'gourmand'], name: 'Warm Amber', liquid: '#e09a3e', glow: '#f2b25a' },
  { tags: ['floral', 'rose', 'romantic'], name: 'Floral', liquid: '#c84a67', glow: '#ff7c98' },
  { tags: ['citrus', 'fresh', 'aquatic', 'green'], name: 'Fresh Citrus', liquid: '#e6d066', glow: '#f6e57c' },
  { tags: ['musky', 'musk', 'clean', 'powdery'], name: 'Soft Musky', liquid: '#efe5d2', glow: '#fff1d8' },
];
const DEFAULT_FAMILY = { name: '', liquid: '#c9a45c', glow: '#e8c787' };

function familyFor(product) {
  const tags = (product.tags || []).map((tag) => String(tag).toLowerCase().trim());
  return FAMILIES.find((family) => family.tags.some((tag) => tags.includes(tag))) || DEFAULT_FAMILY;
}

function isSampler(product) {
  const tags = (product.tags || []).map((tag) => String(tag).toLowerCase());
  return tags.includes('sampler') || /discovery|sampler|coffret/i.test(product.type || '');
}

function el(root, selector) {
  return root.querySelector(selector);
}

function boot(root) {
  const config = JSON.parse(el(root, '[data-boutique-config]').textContent);
  const { strings } = config;
  const products = config.products.filter((product) => product.variants && product.variants.length);
  if (!products.length) {
    root.dataset.state = 'fallback';
    return;
  }

  // Signature bottles first, gift sets at the end of the walk.
  const enriched = products
    .map((product) => ({ ...product, family: familyFor(product), sampler: isSampler(product) }))
    .sort((a, b) => Number(a.sampler) - Number(b.sampler));
  const samplerColors = enriched.filter((p) => !p.sampler).map((p) => p.family.liquid);
  const items = enriched.map((p) => ({
    name: p.title,
    sub: p.type || '',
    liquid: p.family.liquid,
    glow: p.family.glow,
    sampler: p.sampler,
    samplerColors,
  }));

  const ui = {
    canvas: el(root, '.boutique__canvas'),
    gate: el(root, '[data-gate]'),
    progress: el(root, '[data-progress]'),
    gateHint: el(root, '[data-gate-hint]'),
    door: el(root, '[data-door]'),
    hud: el(root, '[data-hud]'),
    labels: el(root, '[data-labels]'),
    slots: el(root, '[data-slots]'),
    hint: el(root, '[data-hint]'),
    panel: el(root, '[data-panel]'),
    bag: el(root, '[data-bag]'),
    bagItems: el(root, '[data-bag-items]'),
    bagEmpty: el(root, '[data-bag-empty]'),
    bagTotal: el(root, '[data-bag-total]'),
    bagCount: el(root, '[data-bag-count]'),
    toast: el(root, '[data-toast]'),
    add: el(root, '[data-add]'),
  };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cart = createCart(config);
  const state = { focus: -1, variant: null, adding: false };
  let labelEls = [];

  const world = new World(ui.canvas, items, {
    reducedMotion,
    brand: config.shopName,
    onFirstMove: () => hideBanner(),
    onDoor: () => askDoor(),
    onPick: (index) => select(index),
    onHover: (index) => {
      labelEls.forEach((label, i) => label.classList.toggle('is-hover', i === index));
    },
    onFrame: () => placeLabels(),
  });

  // --- Labels and hotbar ---------------------------------------------------

  function buildChrome() {
    ui.labels.innerHTML = '';
    ui.slots.innerHTML = '';
    labelEls = enriched.map((product, index) => {
      const label = document.createElement('div');
      label.className = 'boutique__label';
      const name = document.createElement('strong');
      name.textContent = product.title;
      const price = document.createElement('span');
      price.textContent = product.variants[0].price;
      label.append(name, price);
      ui.labels.append(label);

      const li = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'boutique__slot';
      button.style.setProperty('--swatch', product.family.liquid);
      button.innerHTML = '<span class="boutique__swatch" aria-hidden="true"></span><span class="boutique__slot-key" aria-hidden="true"></span><span class="boutique__slot-name"></span>';
      button.querySelector('.boutique__slot-key').textContent = String(index + 1);
      button.querySelector('.boutique__slot-name').textContent = product.title;
      button.addEventListener('click', () => select(index));
      li.append(button);
      ui.slots.append(li);
      return label;
    });
  }

  const labelPoint = { x: 0, y: 0, scale: 1 };
  function placeLabels() {
    const focusMode = state.focus >= 0;
    labelEls.forEach((label, index) => {
      // Labels appear once the shopper is inside, never through the hall walls.
      const point = focusMode || !world.inside ? null : world.labelPosition(index, labelPoint);
      if (!point) {
        label.style.opacity = '0';
        return;
      }
      label.style.opacity = '1';
      label.style.transform = `translate(-50%, -100%) translate(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px) scale(${point.scale.toFixed(3)})`;
    });
  }

  function markSlots() {
    ui.slots.querySelectorAll('.boutique__slot').forEach((slot, index) => {
      slot.classList.toggle('is-active', index === state.focus);
      slot.setAttribute('aria-pressed', index === state.focus ? 'true' : 'false');
    });
  }

  // --- Product panel -------------------------------------------------------

  function renderMeter(container, value) {
    container.innerHTML = '';
    for (let i = 1; i <= 5; i += 1) {
      const dot = document.createElement('i');
      if (i <= value) dot.className = 'is-on';
      container.append(dot);
    }
    container.setAttribute('aria-label', `${value} / 5`);
  }

  function renderVariant() {
    const variant = state.variant;
    el(ui.panel, '[data-p-price]').textContent = variant.price;
    const compare = el(ui.panel, '[data-p-compare]');
    compare.textContent = variant.compare || '';
    compare.hidden = !variant.compare;
    ui.add.disabled = !variant.available || state.adding;
    ui.add.textContent = variant.available ? strings.addToBag : strings.soldOut;
  }

  function renderPanel(product) {
    const panel = ui.panel;
    panel.style.setProperty('--accent', product.family.glow);
    el(panel, '[data-p-family]').textContent = product.sampler ? product.type : product.family.name || product.type;
    el(panel, '[data-p-title]').textContent = product.title;
    el(panel, '[data-p-type]').textContent = product.sampler ? '' : product.type;
    el(panel, '[data-p-link]').href = product.url;

    const hasNotes = product.top || product.heart || product.base;
    el(panel, '[data-p-notes]').hidden = !hasNotes;
    el(panel, '[data-p-top]').textContent = product.top || '—';
    el(panel, '[data-p-heart]').textContent = product.heart || '—';
    el(panel, '[data-p-base]').textContent = product.base || '—';

    const longevity = Number(product.longevity) || 0;
    const sillage = Number(product.sillage) || 0;
    el(panel, '[data-p-meters]').hidden = !(longevity || sillage);
    renderMeter(el(panel, '[data-p-longevity]'), longevity);
    renderMeter(el(panel, '[data-p-sillage]'), sillage);

    const sizes = el(panel, '[data-p-sizes]');
    sizes.innerHTML = '';
    const single = product.variants.length === 1;
    el(panel, '[data-p-sizes-wrap]').hidden = single;
    state.variant = product.variants.find((v) => v.available) || product.variants[0];
    if (!single) {
      product.variants.forEach((variant) => {
        const label = document.createElement('label');
        label.className = 'boutique__size';
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'boutique-size';
        input.value = variant.id;
        input.checked = variant === state.variant;
        input.disabled = !variant.available;
        input.addEventListener('change', () => {
          state.variant = variant;
          renderVariant();
        });
        const text = document.createElement('span');
        text.textContent = variant.title;
        label.append(input, text);
        sizes.append(label);
      });
    }
    renderVariant();
  }

  function select(index) {
    const count = enriched.length;
    const next = ((index % count) + count) % count;
    state.focus = next;
    world.focus(next);
    renderPanel(enriched[next]);
    ui.panel.hidden = false;
    root.dataset.mode = 'focus';
    ui.hint.textContent = strings.hintFocus;
    markSlots();
  }

  function overview() {
    state.focus = -1;
    world.overview();
    ui.panel.hidden = true;
    root.dataset.mode = 'overview';
    ui.hint.textContent = strings.hintOverview;
    markSlots();
  }

  // --- Bag -----------------------------------------------------------------

  let toastTimer;
  function toast(message, isError = false) {
    ui.toast.textContent = message;
    ui.toast.classList.toggle('is-error', isError);
    ui.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      ui.toast.hidden = true;
    }, 2600);
  }

  function renderBag(data) {
    ui.bagCount.textContent = data.item_count;
    ui.bagItems.innerHTML = '';
    ui.bagEmpty.hidden = data.item_count > 0;
    el(ui.bag, '.boutique__bag-foot').hidden = data.item_count === 0;
    ui.bagTotal.textContent = formatMoney(data.total_price, config.moneyFormat);

    data.items.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'boutique__bag-item';
      if (item.image) {
        const img = document.createElement('img');
        const sep = item.image.includes('?') ? '&' : '?';
        img.src = `${item.image}${sep}width=160`;
        img.alt = '';
        img.width = 64;
        img.height = 80;
        img.loading = 'lazy';
        li.append(img);
      }
      const info = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = item.product_title;
      const meta = document.createElement('span');
      const variant = item.variant_title && item.variant_title !== 'Default Title' ? `${item.variant_title} · ` : '';
      meta.textContent = `${variant}${strings.quantity} ${item.quantity}`;
      const price = document.createElement('span');
      price.textContent = formatMoney(item.final_line_price, config.moneyFormat);
      info.append(title, meta, price);
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'boutique__remove';
      remove.textContent = strings.remove;
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try {
          renderBag(await cart.change(item.key, 0));
        } catch (error) {
          remove.disabled = false;
          toast(error.message || strings.addError, true);
        }
      });
      li.append(info, remove);
      ui.bagItems.append(li);
    });
  }

  async function refreshBag() {
    try {
      renderBag(await cart.get());
    } catch {
      /* Bag stays as rendered; the cart page remains available. */
    }
  }

  function openBag() {
    ui.bag.hidden = false;
    root.dataset.bag = 'open';
    refreshBag();
    // preventScroll: the drawer slides in from off-canvas, and a plain focus()
    // would scroll the overflow-hidden boutique sideways.
    el(ui.bag, '[data-bag-close]').focus({ preventScroll: true });
  }

  function closeBag() {
    ui.bag.hidden = true;
    delete root.dataset.bag;
  }

  async function addToBag() {
    if (!state.variant || state.adding) return;
    state.adding = true;
    ui.add.disabled = true;
    ui.add.textContent = strings.adding;
    try {
      await cart.add(state.variant.id, 1);
      toast(`${strings.added} · ${enriched[state.focus].title}`);
      await refreshBag();
      root.classList.remove('is-pulse');
      void root.offsetWidth;
      root.classList.add('is-pulse');
    } catch (error) {
      toast(error.message || strings.addError, true);
    } finally {
      state.adding = false;
      renderVariant();
    }
  }

  // --- Wiring --------------------------------------------------------------

  el(root, '[data-prev]').addEventListener('click', () => select(state.focus < 0 ? enriched.length - 1 : state.focus - 1));
  el(root, '[data-next]').addEventListener('click', () => select(state.focus < 0 ? 0 : state.focus + 1));
  el(root, '[data-overview]').addEventListener('click', overview);
  el(root, '[data-panel-close]').addEventListener('click', overview);
  el(root, '[data-bag-open]').addEventListener('click', openBag);
  el(root, '[data-bag-close]').addEventListener('click', closeBag);
  ui.add.addEventListener('click', addToBag);

  root.addEventListener('keydown', (event) => {
    if (root.dataset.state !== 'ready') return;
    if (event.target.closest('input, textarea, select')) return;
    if (event.key === 'Escape') {
      if (!ui.bag.hidden) closeBag();
      else if (state.focus >= 0) overview();
    } else if (event.key === 'ArrowRight' || event.key === 'd') {
      select(state.focus < 0 ? 0 : state.focus + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'a') {
      select(state.focus < 0 ? enriched.length - 1 : state.focus - 1);
    } else if (/^[1-9]$/.test(event.key) && Number(event.key) <= enriched.length) {
      select(Number(event.key) - 1);
    } else {
      return;
    }
    event.preventDefault();
  });

  const wideQuery = window.matchMedia('(min-width: 900px)');
  const applyWide = () => world.setWide(wideQuery.matches);
  wideQuery.addEventListener('change', applyWide);

  // --- Start ---------------------------------------------------------------

  root.tabIndex = -1;
  buildChrome();
  world
    .build((value) => {
      ui.progress.style.transform = `scaleX(${value})`;
    })
    .then(() => {
      applyWide();
      world.start();
      ui.gateHint.textContent = strings.walkHint;
      root.dataset.state = 'gate';
    })
    .catch((error) => {
      console.error('[boutique]', error);
      root.dataset.state = 'fallback';
    });

  // The banner fades once the shopper takes the first step.
  function hideBanner() {
    ui.gate.classList.add('is-leaving');
    setTimeout(() => {
      ui.gate.hidden = true;
    }, 900);
  }

  // At the doors the shopper chooses push or pull; then the boutique opens.
  function askDoor() {
    ui.door.hidden = false;
    el(ui.door, '[data-door-open]').focus({ preventScroll: true });
  }

  ui.door.querySelectorAll('[data-door-open]').forEach((button) => {
    button.addEventListener('click', () => {
      ui.door.hidden = true;
      ui.gate.hidden = true;
      root.dataset.state = 'ready';
      root.dataset.mode = 'overview';
      ui.hud.hidden = false;
      world.openDoor(button.dataset.doorOpen);
      root.focus({ preventScroll: true });
    });
  });

  refreshBag();
}

document.querySelectorAll('[data-boutique]').forEach((root) => {
  try {
    boot(root);
  } catch (error) {
    console.error('[boutique]', error);
    root.dataset.state = 'fallback';
  }
});
