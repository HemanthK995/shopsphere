const express = require('express');
const { Pool } = require('pg');
const Redis = require('ioredis');

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const redis = new Redis(process.env.REDIS_URL);
const sub = redis.duplicate();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SEED = [
  ['Wireless headphones', 'Audio', 2499, 40, '🎧'],
  ['Bluetooth speaker', 'Audio', 1999, 35, '🔊'],
  ['Mechanical keyboard', 'Computing', 3999, 25, '⌨️'],
  ['Smartwatch', 'Wearables', 4499, 20, '⌚'],
  ['Steel water bottle', 'Home', 599, 120, '🧴'],
  ['Desk lamp', 'Home', 1299, 50, '💡'],
  ['Coffee maker', 'Home', 3499, 15, '☕'],
  ['Everyday backpack', 'Bags', 1799, 60, '🎒'],
  ['Running shoes', 'Sports', 2999, 45, '👟'],
  ['Yoga mat', 'Sports', 899, 70, '🧘'],
  ['Sunglasses', 'Fashion', 1199, 55, '🕶️'],
  ['Notebook set', 'Stationery', 349, 200, '📓'],
];

async function init() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
        price INTEGER NOT NULL, stock INTEGER NOT NULL, emoji TEXT NOT NULL)`);
      const c = await pool.query('SELECT count(*)::int AS n FROM products');
      if (c.rows[0].n === 0)
        for (const p of SEED)
          await pool.query('INSERT INTO products(name,category,price,stock,emoji) VALUES($1,$2,$3,$4,$5)', p);
      return;
    } catch (e) { console.log('waiting for database...', e.message); await sleep(2000); }
  }
  process.exit(1);
}

app.get('/health', (_, res) => res.json({ ok: true }));

app.get('/', async (req, res) => {
  const cached = await redis.get('products:all');
  if (cached) return res.type('json').send(cached);
  const r = await pool.query('SELECT * FROM products ORDER BY id');
  const body = JSON.stringify(r.rows);
  await redis.set('products:all', body, 'EX', 30);
  res.type('json').send(body);
});

app.get('/:id', async (req, res) => {
  const r = await pool.query('SELECT * FROM products WHERE id=$1', [Number(req.params.id)]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Product not found.' });
  res.json(r.rows[0]);
});

// When an order is placed, reduce stock.
sub.subscribe('order.placed');
sub.on('message', async (_, msg) => {
  const { items } = JSON.parse(msg);
  for (const it of items)
    await pool.query('UPDATE products SET stock = GREATEST(stock - $1, 0) WHERE id=$2', [it.qty, it.productId]);
  await redis.del('products:all');
  console.log('stock updated for order');
});

init().then(() => app.listen(3002, () => console.log('product on 3002')));
