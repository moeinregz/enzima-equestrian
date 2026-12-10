const login = document.querySelector('#login');
const dashboard = document.querySelector('#dashboard');
const editor = document.querySelector('#product-form');
const channel = document.querySelector('#channel-form');
const notice = document.querySelector('#notice');
const prices = new Intl.NumberFormat('fa-IR');
const orderStatuses = {
  initiating: 'در حال ایجاد پرداخت', initiation_failed: 'خطا در شروع پرداخت',
  pending: 'در انتظار پرداخت یا تأیید', paid: 'پرداخت‌شده', paid_review: 'پرداخت‌شده، نیازمند بررسی موجودی'
};
let token = '';
let selected;

function setNotice(text) {
  notice.hidden = !text;
  notice.textContent = text;
}

async function api(path, options = {}) {
  const response = await fetch('/api/admin/' + path, {
    ...options,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function renderProducts(products) {
  const list = document.querySelector('#product-list');
  const choices = channel.elements.namedItem('id');
  const previous = choices.value;
  choices.replaceChildren();
  list.replaceChildren();
  if (!products.length) list.textContent = 'هنوز محصولی ثبت نشده است.';
  for (const product of products) {
    choices.add(new Option(product.name, product.id));
    const row = document.createElement('div');
    row.className = 'admin-row';
    const name = document.createElement('span');
    name.textContent = product.name + ' · موجودی ' + prices.format(product.stock) + (product.active ? '' : ' · پنهان');
    const edit = document.createElement('button');
    edit.className = 'add';
    edit.textContent = 'ویرایش';
    edit.addEventListener('click', () => {
      selected = product;
      for (const field of ['id', 'name', 'detail', 'category', 'price', 'stock', 'image']) {
        editor.elements.namedItem(field).value = product[field];
      }
      editor.elements.namedItem('id').readOnly = true;
      editor.elements.namedItem('active').checked = product.active;
      document.querySelector('#editor-title').textContent = 'ویرایش محصول';
      editor.elements.namedItem('name').focus();
    });
    row.append(name, edit);
    list.append(row);
  }
  if (products.some(({ id }) => id === previous)) choices.value = previous;
  channel.querySelector('button').disabled = products.length === 0;
}

function renderOrders(orders) {
  const list = document.querySelector('#orders');
  list.replaceChildren();
  if (!orders.length) list.textContent = 'سفارشی ثبت نشده است.';
  for (const order of orders) {
    const row = document.createElement('details');
    row.className = 'admin-order';
    const heading = document.createElement('summary');
    heading.textContent = (orderStatuses[order.status] || order.status) + ' · ' + prices.format(order.total) + ' تومان';
    row.append(heading);
    for (const line of [
      'شماره سفارش ' + order._id,
      'مشتری ' + order.customer.name + ' · ' + order.customer.phone,
      order.customer.address,
      ...order.items.map(item => item.name + ' × ' + prices.format(item.quantity)),
      ...(order.reference ? ['کد پیگیری درگاه ' + order.reference] : [])
    ]) {
      const text = document.createElement('p');
      text.textContent = line;
      row.append(text);
    }
    list.append(row);
  }
}

async function refresh() {
  const [products, orders] = await Promise.all([api('products'), api('orders')]);
  renderProducts(products);
  renderOrders(orders);
}

async function withButton(button, action) {
  button.disabled = true;
  setNotice('');
  try { await action(); }
  catch (error) { setNotice(error.message); }
  finally { button.disabled = false; }
}

login.addEventListener('submit', event => {
  event.preventDefault();
  void withButton(login.querySelector('button'), async () => {
    token = login.elements.namedItem('key').value.trim();
    try { await refresh(); } catch (error) { token = ''; throw error; }
    login.reset();
    login.hidden = true;
    dashboard.hidden = false;
  });
});

editor.addEventListener('reset', () => {
  selected = undefined;
  editor.elements.namedItem('id').readOnly = false;
  document.querySelector('#editor-title').textContent = 'افزودن محصول';
});

editor.addEventListener('submit', event => {
  event.preventDefault();
  void withButton(editor.querySelector('button'), async () => {
    const { id, ...fields } = Object.fromEntries(new FormData(editor));
    await api('products/' + encodeURIComponent(id), {
      method: 'PUT',
      body: JSON.stringify({ ...fields, price: Number(fields.price), stock: Number(fields.stock),
        active: editor.elements.namedItem('active').checked, create: !selected, version: selected?.version })
    });
    editor.reset();
    setNotice('محصول ذخیره شد.');
    await refresh();
  });
});

channel.elements.namedItem('partner').addEventListener('change', event => {
  document.querySelector('#feed-link').href = '/api/feeds/' + event.target.value;
});

channel.addEventListener('submit', event => {
  event.preventDefault();
  void withButton(channel.querySelector('button'), async () => {
    const { id, partner } = Object.fromEntries(new FormData(channel));
    await api('channels/' + partner + '/' + encodeURIComponent(id), { method: 'POST' });
    setNotice('رابط درخواست را پذیرفت. وضعیت انتشار را در پنل همان بازار بررسی کنید.');
  });
});

document.querySelector('#reload').addEventListener('click', event => void withButton(event.target, refresh));
document.querySelector('#logout').addEventListener('click', () => location.reload());
