const labels = { rider: 'برای سوارکار', horse: 'برای اسب', care: 'داروهای اسب' };
let products = [];
let catalog = { demo: false, checkout: false, shipping: null };
const escape = value => String(value).replace(/[&<>"']/g, symbol =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[symbol]);
const number = new Intl.NumberFormat('fa-IR');
const money = (value) => number.format(value) + ' تومان';
const grid = document.querySelector('#product-grid');
const filters = [...document.querySelectorAll('[data-filter]')];
const searchDialog = document.querySelector('#search-dialog');
const cartDialog = document.querySelector('#cart-dialog');
const query = document.querySelector('#query');
const status = document.querySelector('#status');
const target = document.querySelector('#products');
const cart = Object.create(null);
let toastTimeout;
function showCatalog(category = 'all', search = '', sku = '') {
  filters.forEach((button) => {
    button.setAttribute('aria-pressed', String(!search && button.dataset.filter === category));
  });
  const normalize = (value) => value.replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/‌/g, ' ');
  const matches = products.filter((product) =>
    (!sku || product.id === sku) &&
    (category === 'all' || product.category === category) &&
    normalize(product.name + ' ' + product.detail + ' ' + labels[product.category]).includes(normalize(search))
  );
  grid.innerHTML = matches.map(({ id, category, name, detail, price, image, stock }) => `
    <article class="product"><img loading="lazy" src="${escape(image)}" alt="${escape(name)}">
      <div class="product-copy"><small>${labels[category]}</small><h3>${catalog.demo ? escape(name) : `<a href="/product/${id}">${escape(name)}</a>`}</h3><p>${escape(detail)}</p>
      <div class="product-bottom"><span class="price">${money(price)}</span><button class="add" data-add="${id}" ${stock ? '' : 'disabled'}>${stock ? 'افزودن به سبد' : catalog.demo ? 'محصول نمونه' : 'ناموجود'}</button></div>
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
  content.innerHTML = items.map(({ id, name, price, image, stock }) => `
    <div class="cart-row"><img src="${escape(image)}" alt=""><div><strong>${escape(name)}</strong><small>${money(price * cart[id])}</small></div>
    <div class="qty"><button data-qty="1" data-id="${id}" ${cart[id] >= Math.min(stock, 99) ? 'disabled' : ''} aria-label="افزایش تعداد ${escape(name)}">+</button><span>${number.format(cart[id])}</span><button data-qty="-1" data-id="${id}" aria-label="کاهش تعداد ${escape(name)}">−</button></div></div>
  `).join('') + `<div class="cart-total"><span>جمع سبد</span><span class="price">${money(total)}</span></div>
    ${catalog.checkout ? `
    <p class="demo">هزینهٔ ارسال ${money(catalog.shipping)} · مبلغ نهایی ${money(total + catalog.shipping)}</p>
    <form id="checkout-form" class="stack-form" method="post">
      <label>نام و نام خانوادگی<input name="name" autocomplete="name" required minlength="2" maxlength="100"></label>
      <label>شمارهٔ همراه<input name="phone" autocomplete="tel" inputmode="tel" required minlength="11" maxlength="11"></label>
      <label>نشانی تحویل همراه با شهر و کد پستی<textarea name="address" autocomplete="street-address" required minlength="10" maxlength="500"></textarea></label>
      <p role="status" id="checkout-status"></p><button class="primary">ادامه به درگاه پرداخت</button>
    </form>` : '<p class="demo">درگاه پرداخت هنوز فعال نشده است.</p>'}`;
}
function changeQuantity(id, amount) {
  const product = products.find(item => item.id === id);
  if (!product || (amount > 0 && (cart[id] || 0) >= Math.min(product.stock, 99))) return false;
  const checkout = document.querySelector('#checkout-form');
  const customer = checkout && new FormData(checkout);
  cart[id] = Math.max(0, (cart[id] || 0) + amount);
  if (!cart[id]) delete cart[id];
  try { localStorage.setItem('rakhsh-cart', JSON.stringify(cart)); } catch {}
  updateCart();
  const updatedCheckout = document.querySelector('#checkout-form');
  if (customer && updatedCheckout) {
    for (const [field, value] of customer) updatedCheckout.elements.namedItem(field).value = value;
  }
  return true;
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
  if (!changeQuantity(button.dataset.add, 1)) return;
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
cartDialog.addEventListener('submit', async event => {
  if (event.target.id !== 'checkout-form') return;
  event.preventDefault();
  const form = event.target;
  const submit = form.querySelector('button');
  submit.disabled = true;
  cartDialog.querySelectorAll('[data-qty]').forEach(button => button.disabled = true);
  form.querySelector('[role=status]').textContent = 'در حال اتصال به درگاه…';
  try {
    const response = await fetch('/api/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...Object.fromEntries(new FormData(form)),
        expectedTotal: products.reduce((sum, product) => sum + product.price * (cart[product.id] || 0), catalog.shipping), items: Object.entries(cart).map(([id, quantity]) => ({ id, quantity })) })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    try { sessionStorage.setItem('enzima-checkout', data.order); } catch {}
    location.assign(data.redirect);
  } catch (error) {
    form.querySelector('[role=status]').textContent = error.message || 'ارتباط با فروشگاه برقرار نشد.';
    submit.disabled = false;
    cartDialog.querySelectorAll('[data-qty]').forEach(button => {
      const product = products.find(({ id }) => id === button.dataset.id);
      button.disabled = button.dataset.qty === '1' && cart[product.id] >= Math.min(product.stock, 99);
    });
  }
});
async function loadCatalog() {
  grid.innerHTML = '<p class="empty">در حال بارگیری محصولات…</p>';
  try {
    const response = await fetch('/api/catalog');
    if (!response.ok) throw new Error();
    catalog = await response.json();
    products = catalog.products;
    const params = new URLSearchParams(location.search);
    let payment = params.get('payment');
    const order = params.get('order');
    if (payment === 'paid') {
      payment = 'invalid';
      if (/^[a-f0-9]{24}$/.test(order || '')) {
        try {
          const result = await fetch('/api/payment/status/' + order);
          if (result.ok && (await result.json()).paid) payment = 'paid';
        } catch {}
      }
    }
    try {
      const paid = payment === 'paid' && sessionStorage.getItem('enzima-checkout') === params.get('order');
      const saved = paid ? {} : JSON.parse(localStorage.getItem('rakhsh-cart'));
      if (paid) {
        localStorage.removeItem('rakhsh-cart');
        sessionStorage.removeItem('enzima-checkout');
      }
      for (const { id, stock } of products) {
        if (Number.isSafeInteger(saved?.[id]) && saved[id] > 0 && stock) cart[id] = Math.min(saved[id], stock, 99);
      }
    } catch {}
    if (payment) {
      const messages = { paid: 'پرداخت تأیید شد. شمارهٔ سفارش: ' + (params.get('order') || '—'),
        cancelled: 'پرداخت تکمیل نشد. سبد خرید شما محفوظ است.', invalid: 'پرداخت تأیید نشد.' };
      const banner = document.querySelector('#payment-result');
      banner.textContent = Object.hasOwn(messages, payment) ? messages[payment] : messages.invalid;
      banner.hidden = false;
    }
    showCatalog('all', '', params.get('product') || '');
    updateCart();
  } catch {
    grid.innerHTML = '<p class="empty">دریافت محصولات ممکن نشد. صفحه را دوباره بارگیری کنید.</p>';
    updateCart();
  }
}
loadCatalog();
