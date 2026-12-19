const journalGrid = document.querySelector('#journal-grid');
const storyDialog = document.querySelector('#journal-dialog');
const commentForm = document.querySelector('#comment-form');
const commentNotice = document.querySelector('#comment-notice');
const publishedComments = document.querySelector('#published-comments');
const commentDate = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium' });

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}

async function request(path, options) {
  const response = await fetch('/api/' + path, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}

function openStory(story) {
  document.querySelector('#story-title').textContent = story.title;
  document.querySelector('#story-image').src = story.image;
  document.querySelector('#story-body').replaceChildren(...story.paragraphs.map(text => element('p', text)));
  storyDialog.showModal();
}

function storyCard(story) {
  const card = element('article', '', 'journal-card');
  const image = element('img');
  image.src = story.image;
  image.alt = '';
  image.loading = 'lazy';
  const content = element('div', '', 'journal-copy');
  const button = element('button', 'مطالعهٔ مطلب ←', 'journal-open');
  button.type = 'button';
  button.setAttribute('aria-label', 'مطالعهٔ مطلب، ' + story.title);
  button.addEventListener('click', () => openStory(story));
  content.append(element('span', story.type, 'journal-type'),
    element('h3', story.title), element('p', story.summary), button);
  card.append(image, content);
  return card;
}

const sampleReviews = [
  { name: 'خرید کلاه سوارکاری', text: 'راهنمای اندازه‌گیری کمک کرد سایز مناسب را انتخاب کنم. بند کلاه هم راحت تنظیم شد.' },
  { name: 'خرید زین چرمی', text: 'زین با بسته‌بندی محکم رسید. توضیحات محصول دربارهٔ رنگ و جنس چرم دقیق بود.' },
  { name: 'خرید لوازم نگهداری اسب', text: 'پیش از سفارش دربارهٔ شیوهٔ استفاده سؤال کردم و توضیحات روشنی گرفتم.' }
];

function commentCard({ name, text, createdAt }, sample = false) {
  const row = element('article', '', 'public-comment');
  const quote = element('blockquote', text);
  const mark = element('span', '«', 'quote-mark');
  mark.setAttribute('aria-hidden', 'true');
  const meta = element('div', '', 'review-meta');
  meta.append(element('strong', name),
    element('span', sample ? 'نظر نمونه' : 'خرید تأییدشده', sample ? 'sample-review' : 'verified-purchase'));
  if (!sample) {
    const date = element('time', commentDate.format(new Date(createdAt)));
    date.dateTime = createdAt;
    meta.append(date);
  }
  row.append(mark, quote, meta);
  return row;
}

storyDialog.querySelector('.close').addEventListener('click', () => storyDialog.close());
const submitComment = commentForm.querySelector('button');
let reviewOrder;
commentForm.addEventListener('submit', async event => {
  event.preventDefault();
  if (submitComment.disabled || !reviewOrder) return;
  submitComment.disabled = true;
  commentNotice.textContent = 'در حال ارسال دیدگاه…';
  try {
    await request('comments', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...Object.fromEntries(new FormData(commentForm)), order: reviewOrder })
    });
    commentForm.reset();
    commentForm.hidden = true;
    reviewOrder = undefined;
    commentNotice.textContent = 'دیدگاه ثبت شد و پس از تأیید نمایش داده می‌شود.';
  } catch (error) {
    commentNotice.textContent = error.message || 'ارسال دیدگاه ممکن نشد.';
  } finally {
    submitComment.disabled = !reviewOrder;
  }
});

request('journal').then(({ stories }) => {
  journalGrid.replaceChildren(...stories.map(storyCard));
}).catch(() => {
  journalGrid.replaceChildren(element('p', 'بارگیری مطالب ممکن نشد.', 'empty'));
});

request('comments').then(({ enabled, canReview, order, comments }) => {
  reviewOrder = canReview ? order : undefined;
  commentForm.hidden = !reviewOrder;
  submitComment.disabled = !reviewOrder;
  commentNotice.textContent = reviewOrder ? 'نظر شما پس از بررسی منتشر می‌شود.' : enabled
    ? 'با همان مرورگری که خریدتان را انجام دادید، تا ۹۰ روز پس از پرداخت می‌توانید یک نظر برای آن خرید ثبت کنید.'
    : 'ثبت نظر خریداران در پیش‌نمایش غیرفعال است.';
  const hasPublished = comments.length > 0;
  document.querySelector('#published-comments-title').textContent =
    hasPublished ? 'دیدگاه‌های منتشرشده' : 'نمونه نظرها';
  const cards = hasPublished ? comments.map(comment => commentCard(comment)) :
    sampleReviews.map(comment => commentCard(comment, true));
  publishedComments.replaceChildren(...cards);
}).catch(() => {
  publishedComments.textContent = 'بارگیری دیدگاه‌ها ممکن نشد.';
  commentNotice.textContent = 'برای ارسال دیدگاه، صفحه را دوباره بارگیری کنید.';
});
