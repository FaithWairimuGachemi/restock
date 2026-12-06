# Restock

An inventory-driven website for small and medium shop owners. The owner adds products and quantities, updates sales at the end of each day, and Restock raises a low-stock alert when an item falls below its alert level.

## Features
- Register, log in, and view or edit a profile (passwords stored hashed)
- Inventory dashboard: add, edit, delete products
- End-of-day stock update (subtracts quantity sold, never below zero)
- Low-stock alerts with a per-product alert level (default 20)
- Search products by name
- Sales history stored per day, for spotting fast-moving products

## Tech stack
| Part | Choice |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Node.js + Express |
| Database | MySQL / MariaDB |
| Auth | bcrypt (password hashing) + JWT (login tokens) |
| Config | dotenv |
| Version control | Git + GitHub |

## Project structure
```
restock/
├── server.js          Starts the server and mounts routes
├── config/db.js       Database connection pool
├── middleware/auth.js Protects routes (requires login token)
├── routes/            auth, profile, products, alerts
├── public/            Frontend pages (HTML, CSS, JS)
├── docs/              schema.sql, wireframes.md
├── .env.example       Template for secrets
└── package.json
```

## Setup
1. Install Node.js (v18+) and MySQL or MariaDB.
2. Install dependencies:
   ```
   npm install
   ```
3. Create the database tables:
   ```
   mysql -u root -p < docs/schema.sql
   ```
4. Create a database user for the app:
   ```sql
   CREATE USER 'restock_user'@'localhost' IDENTIFIED BY 'your_password';
   GRANT ALL PRIVILEGES ON restock.* TO 'restock_user'@'localhost';
   FLUSH PRIVILEGES;
   ```
5. Copy `.env.example` to `.env` and fill it in.
6. Start the server:
   ```
   npm run dev
   ```
7. Open `http://localhost:3000/api/health`. It should return `{"status":"ok"}`.

## Environment variables
| Variable | Meaning |
|---|---|
| `PORT` | Server port (default 3000) |
| `DB_HOST` | Database host, usually `localhost` |
| `DB_USER` | Database user |
| `DB_PASSWORD` | Database password |
| `DB_NAME` | Database name (`restock`) |
| `JWT_SECRET` | Long random string used to sign login tokens |

Never commit `.env` to GitHub.

## API endpoints
All routes except register, login, and health need the header `Authorization: Bearer <token>`.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/register` | Create an account |
| POST | `/api/login` | Log in and receive a token |
| GET / PUT | `/api/profile` | View or edit profile |
| GET | `/api/products?search=` | List products, optionally filtered by name |
| POST | `/api/products` | Add a product |
| PUT | `/api/products/:id` | Edit a product |
| DELETE | `/api/products/:id` | Delete a product |
| POST | `/api/products/:id/update-stock` | Subtract quantity sold and check the alert |
| GET | `/api/alerts` | List active alerts |
| PUT | `/api/alerts/:id/read` | Mark an alert as read |
| GET | `/api/health` | Check server and database |

## How alerts work
After any add, edit, or stock update, the server checks whether `quantity < low_stock_level`. If so and the product has no open alert, one is created. When stock rises back above the level, the alert is resolved, so duplicates are never created.

## Database
Four tables: `users`, `products`, `stock_updates`, `alerts`. See `docs/schema.sql`.

## Status
- [x] Planning
- [x] Database design and API design
- [x] Backend (auth, products, alerts, search)
- [ ] Frontend pages
- [ ] Testing
- [ ] Deployment
