const express = require('express');
const Redis = require('ioredis');

const app = express();
app.use(express.json());
const redis = new Redis(process.env.REDIS_URL);
const PRODUCT = process.env.PRODUCT_URL;
const key = (u) => `cart:${u}`;

app.get('/health', (_, res) => res.json({ ok: true }));

app.get('/', async (req, res) => {
  const h = await redis.hgetall(key(req.headers['x-user-id']));
  res.json(Object.values(h).map((v) => JSON.parse(v)));
});

// qty is additive: +1 adds one, -1 removes one.
app.post('/items', async (req, res) => {
  const u = req.headers['x-user-id'];
  const { productId, qty } = req.body || {};
  const r = await fetch(`${PRODUCT}/${Number(productId)}`);
  if (!r.ok) return res.status(404).json({ error: 'Product not found.' });
  const p = await r.json();
  const existing = await redis.hget(key(u), String(p.id));
  const next = (existing ? JSON.parse(existing).qty : 0) + Number(qty || 1);
  if (next <= 0) await redis.hdel(key(u), String(p.id));
  else if (next > p.stock) return res.status(400).json({ error: `Only ${p.stock} of ${p.name} in stock.` });
  else await redis.hset(key(u), String(p.id), JSON.stringify({
    productId: p.id, name: p.name, price: p.price, emoji: p.emoji, qty: next }));
  const h = await redis.hgetall(key(u));
  res.json(Object.values(h).map((v) => JSON.parse(v)));
});

app.delete('/', async (req, res) => {
  await redis.del(key(req.headers['x-user-id']));
  res.json([]);
});

app.listen(3003, () => console.log('cart on 3003'));
