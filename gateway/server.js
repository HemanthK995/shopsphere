const express = require('express');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { createProxyMiddleware } = require('http-proxy-middleware');

const SECRET = process.env.JWT_SECRET;
const SERVICES = {
  auth: process.env.AUTH_URL,
  product: process.env.PRODUCT_URL,
  cart: process.env.CART_URL,
  order: process.env.ORDER_URL,
  payment: process.env.PAYMENT_URL,
  notification: process.env.NOTIFICATION_URL,
};

const app = express();
app.use('/api', rateLimit({ windowMs: 60_000, limit: 300 }));

// Verifies the JWT once, here, then tells downstream services who the user is.
function requireAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try {
    const u = jwt.verify(token, SECRET);
    req.headers['x-user-id'] = String(u.id);
    req.headers['x-user-email'] = u.email;
    req.headers['x-user-name'] = encodeURIComponent(u.name);
    next();
  } catch {
    res.status(401).json({ error: 'Please log in to continue.' });
  }
}

const proxy = (name, prefix) =>
  createProxyMiddleware({
    target: SERVICES[name],
    changeOrigin: true,
    pathRewrite: { [`^/api/${prefix}`]: '' },
    onError: (err, req, res) => res.status(502).json({ error: `${name} service is unavailable.` }),
  });

app.get('/api/health', async (req, res) => {
  const result = { gateway: true };
  await Promise.all(Object.entries(SERVICES).map(async ([name, url]) => {
    try {
      const r = await fetch(url + '/health', { signal: AbortSignal.timeout(1500) });
      result[name] = r.ok;
    } catch { result[name] = false; }
  }));
  res.json(result);
});

app.use('/api/auth', proxy('auth', 'auth'));
app.use('/api/products', proxy('product', 'products'));
app.use('/api/cart', requireAuth, proxy('cart', 'cart'));
app.use('/api/orders', requireAuth, proxy('order', 'orders'));
app.use('/api/notifications', requireAuth, proxy('notification', 'notifications'));
// payment service is internal only: it has no public route.

app.listen(8080, () => console.log('gateway on 8080'));
