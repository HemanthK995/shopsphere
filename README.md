# ShopSphere

An online store built as microservices. Frontend, 7 backend services, PostgreSQL, and Redis.

## Run it

Install Docker Desktop, then from this folder:

    docker compose up --build

Open http://localhost:3000. The first start takes a few minutes while images build.
Register an account, add products to your cart, and place an order.

## Architecture

    Browser -> frontend (nginx :3000) -> gateway (:8080) -> services

| Service | Port | Storage | Job |
|---|---|---|---|
| frontend | 3000 | none | Website (HTML/JS served by nginx) |
| gateway | 8080 | none | Single entry point, JWT check, rate limit, routing |
| auth | 3001 | Postgres `authdb` | Register, login, issues JWT |
| product | 3002 | Postgres `productdb` + Redis cache | Catalog and stock |
| cart | 3003 | Redis | One cart per user |
| order | 3004 | Postgres `orderdb` | Places and lists orders |
| payment | 3005 | Postgres `paymentdb` | Simulated payments (internal only) |
| notification | 3006 | memory | Order confirmation messages |

## What happens on "Place order"

1. Gateway verifies the JWT and forwards the user id.
2. Order service reads the cart, then re-reads price and stock from the product service.
3. Order is saved as PENDING, then the payment service is called.
4. On success the order becomes PAID, the cart is cleared, and `order.placed` is published on Redis.
5. Notification service logs the email. Product service reduces stock.
6. If payment is declined (any order above ₹100,000) the order becomes FAILED and the cart is kept.

## Before real production

- Change `JWT_SECRET` and the Postgres password in `docker-compose.yml` (use secrets).
- Replace the simulated payment with Stripe or Razorpay in `payment/server.js`.
- Replace the notification log with SES, SendGrid, or Twilio.
- Swap Redis pub/sub for RabbitMQ or Kafka if you need guaranteed delivery.
- Put HTTPS in front (Caddy, nginx, or a cloud load balancer).

## Deploy

Easiest: one Linux VM (AWS EC2, Azure VM, DigitalOcean), install Docker, copy this folder, run
`docker compose up -d --build`, and open port 80 or 443.
Next step up: push each image to a registry and write Kubernetes manifests.
