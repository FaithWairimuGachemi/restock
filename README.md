# Restock

Restock is a website that helps small shop owners keep track of their stock. The owner adds products with their quantities and sets a low stock level for each one. At the end of the day the owner enters how many of each product were sold, and the stock goes down by that amount. When a product falls below its low stock level, Restock shows an alert.

We built it to replace paper stock records and to help owners avoid running out of products or buying too much.

## What it does

- Register, log in, and see or edit your profile (passwords are hashed)
- Add, edit and delete products
- Record daily sales, which reduces the stock (it can never go below 0)
- Low stock alert for each product (the default level is 20)
- Search products by name
- Keeps a history of daily sales
- Sales report: units sold per product over the last 7, 30 or 90 days, and how long the stock will last

## Tools used

- Frontend: HTML, CSS and JavaScript
- Backend: Node.js with Express
- Database: MySQL (MariaDB also works)
- bcrypt for password hashing, JSON Web Tokens for login
- dotenv for settings, Git and GitHub for teamwork

## Folders

    restock/
      server.js          starts the server
      config/db.js       database connection
      middleware/auth.js checks the login token
      middleware/rateLimit.js limits repeated login and register attempts
      routes/            auth, profile, products, alerts, reports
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

Do not upload the .env file to GitHub.

## API

Every route except register, login, health and healthz needs the header `Authorization: Bearer <token>`.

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
    GET    /api/health                      check the server and database
    GET    /healthz                         check the server only (for the hosting service)

## How the alerts work

After a product is added, edited or updated, the server checks if its quantity is below its low stock level. If it is, and there is no open alert for that product, a new alert is created. When the product goes back above the level the alert is closed, so the same product never has two alerts at once.

## Database

There are four tables: users, products, stock_updates and alerts. The full definition is in `docs/schema.sql`.

## Progress

Done: planning, database design, backend, landing page, login and register pages, profile page, dashboard, sales report, automated tests, deployment.
