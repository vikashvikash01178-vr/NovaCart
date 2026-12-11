# NovaCart — E-Commerce Web Application

NovaCart is a full-stack e-commerce application built with Node.js, Express, PostgreSQL (`pg` / `@electric-sql/pglite`), and vanilla HTML, CSS, and JavaScript.

## Features

- Product catalog with category filtering, search, and sorting.
- User registration and login with salted scrypt password hashes and HS256 JWT authentication.
- Role-based access for customers and administrators.
- Persistent carts, stock validation, and transactional checkout.
- Order tracking and cancellation with inventory restoration.
- Admin dashboards for revenue, orders, products, low stock, and order status management.
- PGlite embedded PostgreSQL for local development, or an external PostgreSQL server through `DATABASE_URL`.
- Responsive storefront, quick-view product details, and cart drawer.

## Requirements

- Node.js 20 or newer.
- npm.

## Run locally

```bash
npm install
npm start
```

Open <http://localhost:4000> and create an account. New registrations receive the `user` role. The app seeds the product catalog on first run.

By default, embedded PostgreSQL data is stored under `data/pgdata`. Set `PG_DATA_DIR` to change that location or `DATABASE_URL` to use an external PostgreSQL database. Set `PORT` to change the server port. A random temporary JWT key is generated per server process for local use; set a strong, unique `JWT_SECRET` in deployed environments.

## Admin setup

To bootstrap an administrator in a fresh database, set both `ADMIN_EMAIL` and `ADMIN_PASSWORD` before the first run. These values are read only when the database has no users. Configure them through environment variables or your deployment platform's secret settings; do not commit them. If a database already contains users, these settings do not create or change accounts.

See `.env.example` for the supported configuration names.

## Tests

```bash
npm test
```

## Local files and security

The `.gitignore` excludes environment files, database data, and installed dependencies. Never commit database files, real credentials, or production JWT secrets.
