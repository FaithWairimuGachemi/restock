// Alert rule: add an alert when quantity is below low_stock_level,
// and close it when the product is restocked.
// Used by the products routes and by online orders, so the rule lives in one place.
async function syncAlert(conn, productId) {
  const [[p]] = await conn.query('SELECT name, quantity, low_stock_level FROM products WHERE id = ?', [productId]);
  if (!p) return;
  const [open] = await conn.query('SELECT id FROM alerts WHERE product_id = ? AND is_resolved = FALSE', [productId]);

  if (p.quantity < p.low_stock_level) {
    if (open.length === 0) {
      await conn.query('INSERT INTO alerts (product_id, message) VALUES (?, ?)', [
        productId,
        `${p.name} is low: ${p.quantity} left (alert level ${p.low_stock_level}).`,
      ]);
    }
  } else if (open.length > 0) {
    await conn.query('UPDATE alerts SET is_resolved = TRUE WHERE product_id = ? AND is_resolved = FALSE', [productId]);
  }
}

module.exports = { syncAlert };
