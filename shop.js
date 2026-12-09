const labels = { rider: 'برای سوارکار', horse: 'برای اسب', care: 'داروهای اسب' };
const products = [
  { id: 'helmet', category: 'rider', name: 'کلاه سوارکاری کلاسیک', detail: 'روکش مات و بند قابل تنظیم', price: 4250000 },
  { id: 'saddle', category: 'horse', name: 'زین چرمی انگلیسی', detail: 'چرم قهوه‌ای با نشیمن فرم‌دار', price: 18750000 },
  { id: 'supplement', category: 'care', name: 'مکمل مراقبت از سم اسب', detail: 'مکمل تغذیه‌ای برای مراقبت روزانه از سم', price: 1680000 },
];
const number = new Intl.NumberFormat('fa-IR');
const money = (value) => number.format(value) + ' تومان';
const grid = document.querySelector('#product-grid');
const filters = [...document.querySelectorAll('[data-filter]')];
const searchDialog = document.querySelector('#search-dialog');
const cartDialog = document.querySelector('#cart-dialog');
const query = document.querySelector('#query');
const status = document.querySelector('#status');
const target = document.querySelector('#products');
let cart = {};
try {
  const saved = JSON.parse(localStorage.getItem('rakhsh-cart'));
  for (const { id } of products) {
    if (Number.isSafeInteger(saved?.[id]) && saved[id] > 0) cart[id] = saved[id];
  }
} catch {}
let toastTimeout;
function showCatalog(category = 'all', search = '') {
  filters.forEach((button) => {
    button.setAttribute('aria-pressed', String(!search && button.dataset.filter === category));
  });
  const normalize = (value) => value.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/‌/g, ' ');
  const matches = products.filter((product) =>
    (category === 'all' || product.category === category) &&
    normalize(product.name + ' ' + product.detail + ' ' + labels[product.category]).includes(normalize(search))
  );
  grid.innerHTML = matches.map(({ id, category, name, detail, price }) => `
    <article class="product"><img loading="lazy" src="assets/${id}.webp" alt="${name}">
      <div class="product-copy"><small>${labels[category]}</small><h3>${name}</h3><p>${detail}</p>
      <div class="product-bottom"><span class="price">${money(price)}</span><button class="add" data-add="${id}">افزودن به سبد</button></div>
      </div>
    </article>`).join('') || '<p class="empty">محصولی پیدا نشد. دستهٔ دیگری را انتخاب کنید یا دوباره جست‌وجو کنید.</p>';
}
function updateCart() {
  const items = products.filter(({ id }) => cart[id]);
  document.querySelector('#cart-count').textContent = number.format(items.reduce((sum, { id }) => sum + cart[id], 0));
  const content = document.querySelector('#cart-content');
  if (!items.length) {
    content.innerHTML = '<p>سبد خرید شما خالی است.</p>';
    return;
  }
  const total = items.reduce((sum, { id, price }) => sum + price * cart[id], 0);
  content.innerHTML = items.map(({ id, name, price }) => `
    <div class="cart-row"><img src="assets/${id}.webp" alt=""><div><strong>${name}</strong><small>${money(price * cart[id])}</small></div>
    <div class="qty"><button data-qty="1" data-id="${id}" aria-label="افزایش تعداد ${name}">+</button><span>${number.format(cart[id])}</span><button data-qty="-1" data-id="${id}" aria-label="کاهش تعداد ${name}">−</button></div></div>
  `).join('') + `<div class="cart-total"><span>جمع سبد</span><span class="price">${money(total)}</span></div>
    <p class="demo">محصولات و قیمت‌ها نمونه‌اند. ثبت سفارش و پرداخت در پیش‌نمایش غیرفعال است.</p>`;
}
function changeQuantity(id, amount) {
  cart[id] = Math.max(0, (cart[id] || 0) + amount);
  if (!cart[id]) delete cart[id];
  try { localStorage.setItem('rakhsh-cart', JSON.stringify(cart)); } catch {}
  updateCart();
}
document.querySelectorAll('[data-category]').forEach((link) => {
  link.addEventListener('click', () => showCatalog(link.dataset.category));
});
filters.forEach((button) => button.addEventListener('click', () => showCatalog(button.dataset.filter)));
document.querySelector('#search-open').addEventListener('click', () => searchDialog.showModal());
document.querySelector('#cart-open').addEventListener('click', () => cartDialog.showModal());
for (const dialog of [searchDialog, cartDialog]) {
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
}
document.querySelector('#search-form').addEventListener('submit', (event) => {
  event.preventDefault();
  showCatalog('all', query.value.trim());
  searchDialog.close();
  target.scrollIntoView();
});
grid.addEventListener('click', (event) => {
  const button = event.target.closest('[data-add]');
  if (!button) return;
  changeQuantity(button.dataset.add, 1);
  status.textContent = 'محصول به سبد خرید اضافه شد.';
  status.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => status.classList.remove('show'), 2200);
});
cartDialog.addEventListener('click', (event) => {
  const button = event.target.closest('[data-qty]');
  if (!button) return;
  const { id, qty } = button.dataset;
  changeQuantity(id, Number(qty));
  (cartDialog.querySelector(`[data-id="${id}"][data-qty="${qty}"]`) || cartDialog.querySelector('.close')).focus();
});
showCatalog();
updateCart();
