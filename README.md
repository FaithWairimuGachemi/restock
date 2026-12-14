# Restock

Restock is an electronics store (TVs, phones, laptops, woofers, phone stands and accessories) that only sells what is actually on the shelf. Customers browse aisles, filter by brand and price, and see on every product how many are left. They add items to a cart and pay with M-PESA. When a payment goes through the order is created, the stock goes down and the owner packs and delivers it. When a product falls below its low stock level, Restock alerts the owner to restock, which is where the name comes from. A sold-out product can't be ordered; the customer can leave a number to be told when it is back.

The owner side is also a stock book: sales made at the counter are entered under "Sold today", so online and counter sales come out of one stock count.

We built it to replace paper stock records and to help owners avoid running out of products or buying too much.

## What it does

The store (no login needed), laid out like the big Kenyan stores (Jumia, Kilimall):

- Home page with banners, a flash sale with a countdown and "items left" bars, aisle tiles, best sellers, biggest discounts, one row per aisle and a brand list
- Aisle and search pages (`/c/tvs`, `/search?q=`) with filters for brand, price, in stock, discount and flash sale, five sort orders and pages
- Product pages (`/p/<id>-<name>`) with the photo (zoom on hover), price and discount, a live stock bar, specifications, similar products and a WhatsApp share link. Shared links show the product's name, price and photo
- "Tell me when it's back" on sold-out products; the owner sees the waiting customers on the dashboard
- Only products that have a price are shown
- Live stock labels, and a cart that never takes more than what is in stock
- Checkout with a real M-PESA prompt on the customer's phone through Cyzora Pay (or a practice prompt when no Cyzora key is set). If the prompt is cancelled, times out or the PIN is wrong, the order page says why and can send the prompt again, to the same or another number. Payment is confirmed with Cyzora before an order counts as paid
- Stock is held for 15 minutes while the customer pays, so two people can not pay for the last item. Unpaid orders give their items back
- An order page with a receipt that follows the order: Paid, Packed, On the way, Delivered
- Shopper accounts (optional, guests can still buy): create an account with email and password, sign in, sign out, forgot password (a link by email that works once, for 30 minutes), change password
- My account page: past orders with tracking and "Buy again", saved delivery details that fill the checkout form, and the shopper's own details. Orders placed as a guest on the same phone join the account when the shopper signs in
- Installable web app: "Get the app" adds Restock to the phone's home screen, with its own icon, a bottom bar (Home, Aisles, Cart, Account) and an offline page

The owner side:

- Register, log in, and see or edit your profile (passwords are hashed)
- Add, edit and delete products, with a photo upload, aisle, brand, old price (shown crossed out), flash sale end time, description and specifications
- Record daily sales, which reduces the stock (it can never go below 0)
- Low stock alert for each product (the default level is 20)
- Search products by name
- Keeps a history of daily sales
- Sales report: units sold per product over the last 7, 30 or 90 days, and how long the stock will last (online orders count too)
- Orders page: paid orders to pack, moved one step at a time to delivered

## How it fits together

    Phone or laptop browser
      the store, cart, checkout, order page, account (HTML, CSS, JS; works as an installable web app)
           |  HTTPS (Let's Encrypt certificate)
           v
    Node.js + Express server (server.js)
      security layer: helmet headers, rate limits, input checks, login tokens
      routes: store, shop (orders), customer, auth, products, orders, reports, mpesa
           |                                   |
           v                                   v
    MySQL / MariaDB                       Cyzora Pay  ->  M-PESA prompt on the customer's phone
      products, orders, customers,          the result comes back on the webhook and is
      stock, alerts                         checked with Cyzora before the order counts as paid

An order step by step:

1. The customer adds items to the cart. The cart is kept in the browser and checked against the live stock.
2. At checkout the server checks every item again, creates the order and holds the stock for 15 minutes.
3. The server asks Cyzora Pay to send an M-PESA prompt to the customer's phone.
4. The customer types the M-PESA PIN. Cyzora tells the server on the webhook, and the order page also asks every few seconds.
5. The server asks Cyzora once more for the result. Only a successful payment for the exact amount marks the order Paid.
6. The stock goes down for good, a low-stock alert is raised if needed, and the receipt shows the M-PESA code.
7. The owner moves the order Paid, Packed, On the way, Delivered, and the customer sees each step.

## Security

Where and how the app is protected:

- **HTTPS**: the live site has a Let's Encrypt certificate, plain http is sent to https, and the Strict-Transport-Security header tells browsers to use https only.
- **Password hashing**: staff and shopper passwords are stored as bcrypt hashes (cost 10), never as text. Reset links are random 32-byte tokens; only their SHA-256 hash is stored, they work once and expire after 30 minutes.
- **Login tokens (JWT)**: staff and shoppers get signed tokens. Shopper tokens are signed with a different key and carry a version number, so changing or resetting the password signs out every other device. A shopper token can't open staff pages.
- **SQL injection**: every query uses placeholders (`?`), so typed text is never run as SQL.
- **XSS**: pages build text with `textContent` instead of inserting HTML, the product pages escape names in link previews, and helmet sets a Content-Security-Policy that only allows the site's own scripts.
- **Input checks**: every form is checked on the server (lengths, email and Safaricom phone formats, quantities against stock), and request bodies are capped at 10 kB.
- **Bot and brute-force protection**: rate limits on login (20 tries per 15 minutes), sign-up, orders, M-PESA prompts and password resets.
- **Payments**: no card details are ever collected. M-PESA results are trusted only after asking Cyzora directly, and webhooks are signed (HMAC-SHA256) and checked. Order pages need the order's secret token, compared in constant time.
- **Secrets**: keys live in `.env` on the server (not in GitHub). The live demo caps every prompt at KSh 1.

## Tools used

- Frontend: HTML, CSS and JavaScript
- Backend: Node.js with Express
- Database: MySQL (MariaDB also works)
- bcrypt for password hashing, JSON Web Tokens for login
- helmet (security headers) and express-rate-limit (rate limits)
- A service worker and a web app manifest for the installable app
- Cyzora Pay (an M-PESA payment gateway) for the M-PESA prompts and payment confirmation
- dotenv for settings, Git and GitHub for teamwork

## Folders

    restock/
      server.js          starts the server
      config/db.js       database connection
      middleware/auth.js checks the login token
      middleware/rateLimit.js limits repeated login and register attempts
      routes/            store, shop (orders), customer, mpesa, auth, profile, products, alerts, reports, orders
      services/          catalog, stock, orders, M-PESA (Cyzora), shopper login, email
      public/            the web pages (HTML, CSS, JS)
      docs/              schema.sql and wireframes.md
      scripts/setup-db.js creates the tables
      tests/             automated API tests
      .env.example       example settings file
      package.json

## How to run it

1. Install Node.js (version 18 or newer) and MySQL or MariaDB.
2. In the project folder run `npm install`.
3. Create the database and a user for the project (in the `mysql` or `mariadb` client):

       CREATE DATABASE restock;
       CREATE USER 'restock_user'@'localhost' IDENTIFIED BY 'your_password';
       GRANT ALL PRIVILEGES ON restock.* TO 'restock_user'@'localhost';
       FLUSH PRIVILEGES;

4. Copy `.env.example` to `.env` and fill in your values.
5. Create the tables: `npm run setup-db` (or `mysql -u root -p < docs/schema.sql`).
6. Run `npm run dev`.
7. Open http://localhost:3000/api/health. It should show `{"status":"ok"}`.
8. Run the tests with `npm test`. They use the database in `.env` and delete their test accounts when they finish.

## Settings in .env

- PORT: the port for the server, 3000 by default
- DB_HOST: usually localhost
- DB_PORT: 3306 by default (TiDB Cloud uses 4000)
- DB_USER and DB_PASSWORD: the database user you created
- DB_NAME: restock
- DB_SSL: true for hosted databases that need an encrypted connection
- JWT_SECRET: a long random string (at least 32 characters) used to sign login tokens
- NODE_ENV: production on the hosting service
- STORE_SLUG: the shop address of the account whose products the store sells (`restock` by default)
- SIGNUP_OPEN: set to `false` on the live site, so nobody else can create an account
- SITE_URL: the site's public address for link previews (`https://restock.co.ke` by default)
- CYZORA_API_KEY: the secret key from the API keys page of the Cyzora Pay dashboard (`sk_live_...` for real money, `sk_test_...` for Cyzora's test mode). Leave it empty to run the shop in practice mode, where the customer types any 4 numbers as the PIN and no money moves
- CYZORA_WEBHOOK_SECRET: optional, the `whsec_...` secret Cyzora shows when the webhook URL `https://<site>/api/mpesa/webhook` is added on its Webhooks page. Without a webhook the order page asks Cyzora itself every few seconds
- MPESA_TEST_AMOUNT: optional, for demos: every prompt asks for this many shillings whatever the order total (the live demo uses 1)

Do not upload the .env file to GitHub.

## API

Every route except register, login, health, healthz and the shop routes needs the header `Authorization: Bearer <token>`.

    POST   /api/register                    create an account
    POST   /api/login                       log in, returns a token
    GET    /api/profile                     see your details
    PUT    /api/profile                     edit your details
    GET    /api/products?search=            list products, filter by name
    POST   /api/products                    add a product
    PUT    /api/products/:id                edit a product
    DELETE /api/products/:id                delete a product
    POST   /api/products/:id/update-stock   subtract the quantity sold
    GET    /api/alerts                      list current alerts
    PUT    /api/alerts/:id/read             mark an alert as read
    GET    /api/reports/sales?days=7        units sold per product (days: 7, 30 or 90)
    GET    /api/orders?view=active          your shop's orders (active, waiting, done or all)
    PUT    /api/orders/:id/status           move an order one step: packed, dispatched, delivered

    POST   /api/products/:id/photo          upload a product photo (the body is the JPG, PNG or WEBP itself)
    GET    /api/products/waiting            customers waiting for a sold-out product
    POST   /api/products/waiting/:id/done   mark a waiting customer as told

    Store routes (public):
    GET    /api/store                       the home page: aisles, brands, flash sale, best sellers, rows
    GET    /api/store/products              an aisle or search: ?category= &q= &brand=A,B &min= &max=
                                            &instock=1 &deals=1 &flash=1 &sort=popular|new|price-asc|price-desc|discount &page=
                                            or ?ids=1,2,3 for the cart
    GET    /api/store/products/:id          one product with its specifications and similar products
    POST   /api/store/products/:id/notify   "tell me when it's back" for a sold-out product

    Shop routes (public):
    GET    /api/shop/:shop                  the shop's products with prices and live stock
    POST   /api/shop/:shop/orders           place an order and start the M-PESA payment
    GET    /api/shop/orders/:code?t=        the customer's order page (t is the order's secret token)
    POST   /api/shop/orders/:code/pay-again send the M-PESA prompt again (optionally to another number)
    POST   /api/shop/orders/:code/test-pay  practice payment, only when no Cyzora key is set
    POST   /api/shop/orders/:code/cancel    cancel an unpaid order
    Shopper routes (public; the ones after login need the shopper's token):
    POST   /api/customer/register           create a shopper account
    POST   /api/customer/login              sign in, returns a shopper token
    POST   /api/customer/forgot             email a reset link (the same answer whether or not the email has an account)
    POST   /api/customer/reset              set a new password with the link's token
    GET    /api/customer/me                 the shopper's details (PUT to change them)
    PUT    /api/customer/password           change the password (signs out other devices)
    GET    /api/customer/orders             the shopper's orders with their tracking
    POST   /api/customer/orders/claim       add orders placed as a guest on this phone
    GET    /api/customer/addresses          saved delivery details (POST to add, PUT /:id, DELETE /:id, POST /:id/default)

    POST   /api/mpesa/webhook               Cyzora Pay reports how a prompt ended (checked with Cyzora before use)
    GET    /api/health                      check the server and database
    GET    /healthz                         check the server only (for the hosting service)

## How the alerts work

After a product is added, edited or updated, the server checks if its quantity is below its low stock level. If it is, and there is no open alert for that product, a new alert is created. When the product goes back above the level the alert is closed, so the same product never has two alerts at once.

## Database

There are nine tables: users (staff), products, stock_updates, alerts, customers (shoppers), customer_addresses, orders, order_items and stock_requests ("tell me when it's back"). The full definition is in `docs/schema.sql`. Running `npm run setup-db` on an older database adds the new columns (shop address, price and the store details) and tables.

## Progress

Done: planning, database design, backend, landing page, login and register pages, profile page, dashboard, sales report, automated tests, deployment, online shop with cart, M-PESA checkout through Cyzora Pay and order tracking, the electronics store front (aisles, filters, product pages, flash sales, photos, "tell me when it's back"), shopper accounts and the installable web app.

Live at https://restock.co.ke. 48 automated tests (`npm test`).
