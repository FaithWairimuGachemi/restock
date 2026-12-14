// The store front: which account is the store, its aisles, and how a product looks to a customer.
const db = require('../config/db');

// restock.co.ke is one electronics store. Its products belong to the account with this shop address.
const STORE_SLUG = (process.env.STORE_SLUG || 'restock').toLowerCase();

// The aisles, in the order they appear in the menu
const CATEGORIES = [
  { slug: 'tvs', name: 'TVs', short: 'TVs' },
  { slug: 'phones', name: 'Phones & Tablets', short: 'Phones' },
  { slug: 'laptops', name: 'Laptops', short: 'Laptops' },
  { slug: 'audio', name: 'Audio & Woofers', short: 'Audio' },
  { slug: 'accessories', name: 'Phone Stands & Accessories', short: 'Accessories' },
];
const CATEGORY_SLUGS = CATEGORIES.map((c) => c.slug);
const categoryName = (slug) => (CATEGORIES.find((c) => c.slug === slug) || {}).name || null;

async function findStore() {
  const [[store]] = await db.query('SELECT id, username AS name, shop_slug AS slug FROM users WHERE shop_slug = ?', [STORE_SLUG]);
  return store || null;
}

function stockState(p) {
  if (p.quantity <= 0) return 'out';
  if (p.quantity < p.low_stock_level) return 'low';
  return 'in';
}

// "Samsung 43\" Crystal UHD" -> "samsung-43-crystal-uhd", for readable product addresses
function productSlug(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/["'’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}

function parseSpecs(text) {
  if (!text) return [];
  try {
    const obj = JSON.parse(text);
    return Object.entries(obj)
      .filter(([k, v]) => k && v !== null && v !== '')
      .map(([label, value]) => ({ label: String(label), value: String(value) }));
  } catch {
    return [];
  }
}

// A flash sale is on while its end time is in the future
const onSale = (p, now = new Date()) => Boolean(p.sale_ends_at) && new Date(p.sale_ends_at) > now;

// What a customer may see of a product. Owner settings (the alert level) stay out;
// the stock is shown as a state plus the number left.
function publicProduct(p, soldRecently = 0) {
  const old = p.old_price && p.old_price > p.price ? p.old_price : null;
  const flash = onSale(p);
  return {
    id: p.id,
    slug: productSlug(p.name),
    name: p.name,
    brand: p.brand || null,
    category: p.category || null,
    price: p.price,
    old_price: old,
    discount: old ? Math.round(((old - p.price) / old) * 100) : 0,
    image: p.image || null,
    stock: stockState(p),
    available: Math.max(p.quantity, 0),
    // how much of the recent stock is still here, for the "items left" bar
    left_share: p.quantity <= 0 ? 0 : Math.max(0.06, Math.min(1, p.quantity / (p.quantity + Number(soldRecently || 0)))),
    sold_recently: Number(soldRecently || 0),
    flash_ends_at: flash ? new Date(p.sale_ends_at).toISOString() : null,
  };
}

const PRODUCT_COLUMNS =
  'p.id, p.name, p.price, p.quantity, p.low_stock_level, p.category, p.brand, p.old_price, p.image, p.sale_ends_at, p.created_at';

// units sold in the last 30 days, for "popular" and the stock bars
const SOLD_30 = `(SELECT COALESCE(SUM(s.quantity_sold), 0) FROM stock_updates s
                  WHERE s.product_id = p.id AND s.update_date >= CURDATE() - INTERVAL 30 DAY)`;

module.exports = {
  STORE_SLUG,
  CATEGORIES,
  CATEGORY_SLUGS,
  categoryName,
  findStore,
  stockState,
  productSlug,
  parseSpecs,
  publicProduct,
  PRODUCT_COLUMNS,
  SOLD_30,
};
