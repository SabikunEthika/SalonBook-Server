# SalonBook Server

Express REST API for SalonBook, a role-based salon appointment booking platform. The API manages services, appointment requests, customer access, administrator workflows, and Stripe payments backed by MongoDB.

## Important features

- JWT verification through Better Auth's JWKS endpoint using `jose`
- Role and blocked-user authorization middleware
- Public service search, category filtering, and price sorting
- Admin service, appointment, customer, and transaction management
- Customer-only appointment booking with duplicate-slot protection
- Stripe Checkout with verified webhook-based payment updates
- CORS protection and consistent JSON error responses

## Technology stack

- Node.js and Express
- MongoDB driver
- Better Auth JWT/JWKS verification
- Stripe Checkout and webhooks
- JavaScript (ES modules)

## Local installation

```bash
npm install
copy .env.example .env
npm run dev
```

The API runs on `http://localhost:5000` by default. Use `npm start` for a production-style start.

## Environment variables

Create a `.env` file locally or configure these names in Vercel. Never commit secret values.

```text
PORT
MONGODB_URI
CLIENT_URL
AUTH_URL
STRIPE_SECRET_KEY
STRIPE_WEBHOOK_SECRET
```

`CLIENT_URL` may contain comma-separated allowed client origins. For local Stripe testing, run:

```bash
stripe listen --forward-to http://localhost:5000/api/payments/webhook
```

The `whsec_...` value printed by Stripe is only for local forwarding. A deployed Vercel endpoint requires a separate webhook secret configured in Stripe Dashboard.

## API route groups

- `GET /api/services` and `GET /api/categories` — public browsing
- `/api/services/:id` — authenticated service details
- `/api/appointments` — customer booking and appointment history
- `/api/payments` — customer Checkout and payment status
- `/api/admin/services` — admin service management
- `/api/admin/appointments` — admin appointment management
- `/api/admin/users` — admin customer management
- `/api/admin` — admin dashboard statistics and transactions

## Deployment

1. Create a Vercel project from this repository.
2. Select the branch that contains the final server changes.
3. Add all variables listed above in Vercel Project Settings → Environment Variables.
4. Set `CLIENT_URL` to the deployed SalonBook client URL.
5. Set `AUTH_URL` to the deployed client URL where Better Auth runs.
6. Add a Stripe webhook endpoint at `https://YOUR_SERVER_DOMAIN/api/payments/webhook`.
7. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`.
8. Copy the production signing secret into `STRIPE_WEBHOOK_SECRET` and redeploy.

## Repositories

- Client: [SalonBook-Client](https://github.com/SabikunEthika/SalonBook-Client)
- Server: [SalonBook-Server](https://github.com/SabikunEthika/SalonBook-Server)
- Live client: [salon-book-client-gilt.vercel.app](https://salon-book-client-gilt.vercel.app/)
- Live server: configure after the API deployment is finalized.
