export const taxonomy = {
  rider: {
    title: 'برای سوارکار',
    groups: {
      shirts: 'پیراهن سوارکاری', helmets: 'کلاه', jackets: 'کت', gloves: 'دستکش',
      breeches: 'شلوار', footwear: 'کفش', chaps: 'گتر', socks: 'جوراب',
      coats: 'کاپشن', accessories: 'اکسسوری سوارکار'
    }
  },
  horse: {
    title: 'برای اسب',
    groups: {
      breastplates: 'سینه‌بند', bridles: 'کله‌گیر و دست‌جلو', saddlepads: 'پدهای زیر زین',
      tendonboots: 'تاندون‌بند', hoofboots: 'روسُمی', halters: 'کله‌گیرهای استراحت',
      transport: 'وسایل حمل‌ونقل', accessories: 'اکسسوری اسب'
    }
  },
  care: {
    title: 'داروها و مکمل‌ها',
    groups: {
      mane: 'یال و دم', dewormers: 'ضدانگل', concentrates: 'کنسانتره',
      oils: 'روغن‌های خوراکی', supplements: 'مکمل‌ها', electrolytes: 'الکترولیت‌ها'
    }
  },
  saddles: {
    title: 'زین‌ها',
    groups: { new: 'زین‌های نو', used: 'زین کارکرده', care: 'اکسسوری‌های نگهداری زین' }
  },
  pets: { title: 'محصولات پت‌شاپ', groups: {} }
};

export function productPlacement(product) {
  const name = product.name.trim();
  if (product.category === 'horse' && !product.subcategory &&
    /^(?:زین[\s‌]|زین$)(?!و[\s‌])/.test(name)) {
    return { category: 'saddles', subcategory: /کارکرده|دست[\s‌]?دوم/.test(name) ? 'used' : 'new' };
  }

  let { category, subcategory } = product;
  if (!subcategory && category === 'rider' && /^(?:کلاه|كلاه)(?:[\s‌]|$)/.test(name)) subcategory = 'helmets';
  if (!subcategory && category === 'care' && /^مکمل(?:[\s‌]|$)/.test(name)) subcategory = 'supplements';
  return { category, subcategory };
}
