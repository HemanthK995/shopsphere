const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function init() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY, order_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
        amount INTEGER NOT NULL, status TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())`);
      return;
    } catch (e) { console.log('waiting for database...', e.message); await sleep(2000); }
  }
  process.exit(1);
}

app.get('/health', (_, res) => res.json({ ok: true }));

// Simulated gateway. To go live, call Stripe or Razorpay here instead.
// Orders above 100000 are declined so you can test the failure path.
app.post('/pay', async (req, res) => {
  const { orderId, userId, amount } = req.body;
  const status = amount > 100000 ? 'DECLINED' : 'SUCCESS';
  const r = await pool.query(
    'INSERT INTO payments(order_id,user_id,amount,status) VALUES($1,$2,$3,$4) RETURNING id',
    [orderId, userId, amount, status]);
  if (status === 'DECLINED') return res.status(402).json({ status, error: 'Payment was declined.' });
  res.json({ status, paymentId: r.rows[0].id });
});

init().then(() => app.listen(3005, () => console.log('payment on 3005')));
