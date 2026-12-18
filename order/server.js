const express = require('express');
const { Pool } = require('pg');
const Redis = require('ioredis');

const app = express();
app.use(express.json());
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const redis = new Redis(process.env.REDIS_URL);
const { CART_URL, PRODUCT_URL, PAYMENT_URL } = process.env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function init() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL, email TEXT NOT NULL,
        total INTEGER NOT NULL, status TEXT NOT NULL, items JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT now())`);
      return;
    } catch (e) { console.log('waiting for database...', e.message); await sleep(2000); }
  }
  process.exit(1);
}

app.get('/health', (_, res) => res.json({ ok: true }));

app.get('/', async (req, res) => {
  const r = await pool.query(
    'SELECT id,status,total,items,created_at FROM orders WHERE user_id=$1 ORDER BY id DESC',
    [Number(req.headers['x-user-id'])]);
  res.json(r.rows);
});

app.post('/', async (req, res) => {
  const userId = Number(req.headers['x-user-id']);
  const email = req.headers['x-user-email'];
  const name = decodeURIComponent(req.headers['x-user-name'] || '');
  const h = { 'x-user-id': String(userId) };

  const cart = await (await fetch(CART_URL + '/', { headers: h })).json();
  if (!cart.length) return res.status(400).json({ error: 'Your cart is empty.' });

  // Re-read prices and stock from the product service. Never trust the browser.
  const items = [];
  let total = 0;
  for (const c of cart) {
    const r = await fetch(`${PRODUCT_URL}/${c.productId}`);
    if (!r.ok) return res.status(400).json({ error: `${c.name} is no longer available.` });
    const p = await r.json();
    if (p.stock < c.qty) return res.status(400).json({ error: `Only ${p.stock} of ${p.name} left in stock.` });
    items.push({ productId: p.id, name: p.name, emoji: p.emoji, price: p.price, qty: c.qty });
    total += p.price * c.qty;
  }

  const ins = await pool.query(
    "INSERT INTO orders(user_id,email,total,status,items) VALUES($1,$2,$3,'PENDING',$4) RETURNING id",
    [userId, email, total, JSON.stringify(items)]);
  const orderId = ins.rows[0].id;

  const pay = await fetch(PAYMENT_URL + '/pay', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ orderId, userId, amount: total }),
  });
  if (!pay.ok) {
    await pool.query("UPDATE orders SET status='FAILED' WHERE id=$1", [orderId]);
    return res.status(402).json({ error: 'Payment was declined. Your cart is unchanged.' });
  }

  await pool.query("UPDATE orders SET status='PAID' WHERE id=$1", [orderId]);
  await fetch(CART_URL + '/', { method: 'DELETE', headers: h });
  await redis.publish('order.placed', JSON.stringify({ orderId, userId, email, name, total, items }));
  res.status(201).json({ id: orderId, status: 'PAID', total, items });
});

init().then(() => app.listen(3004, () => console.log('order on 3004')));
