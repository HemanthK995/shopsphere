const express = require('express');
const Redis = require('ioredis');

const app = express();
const sub = new Redis(process.env.REDIS_URL);
const inbox = []; // in memory for the demo. Use a database or a real provider in production.

app.get('/health', (_, res) => res.json({ ok: true }));

app.get('/', (req, res) => {
  const u = Number(req.headers['x-user-id']);
  res.json(inbox.filter((n) => n.userId === u).slice(0, 20));
});

sub.subscribe('order.placed');
sub.on('message', (_, msg) => {
  const o = JSON.parse(msg);
  const text = `Order #${o.orderId} confirmed. Total ₹${o.total.toLocaleString('en-IN')}.`;
  // Replace with SendGrid, SES, or Twilio.
  console.log(`EMAIL to ${o.email}: ${text}`);
  inbox.unshift({ userId: o.userId, channel: 'Email', to: o.email, text, at: new Date().toISOString() });
  inbox.length = Math.min(inbox.length, 200);
});

app.listen(3006, () => console.log('notification on 3006'));
