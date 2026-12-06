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
      routes/            auth, profile, products, alerts
      public/            the web pages (HTML, CSS, JS)
      docs/              schema.sql and wireframes.md
      .env.example       example settings file
      package.json

## How to run it

1. Install Node.js (version 18 or newer) and MySQL or MariaDB.
2. In the project folder run `npm install`.
3. Create the tables: `mysql -u root -p < docs/schema.sql`
4. Create a database user for the project:

       CREATE USER 'restock_user'@'localhost' IDENTIFIED BY 'your_password';
       GRANT ALL PRIVILEGES ON restock.* TO 'restock_user'@'localhost';
       FLUSH PRIVILEGES;

5. Copy `.env.example` to `.env` and fill in your values.
6. Run `npm run dev`.
7. Open http://localhost:3000/api/health. It should show `{"status":"ok"}`.

## Settings in .env

- PORT: the port for the server, 3000 by default
- DB_HOST: usually localhost
- DB_USER and DB_PASSWORD: the database user you created
- DB_NAME: restock
- JWT_SECRET: a long random string used to sign login tokens

Do not upload the .env file to GitHub.

## API

Every route except register, login and health needs the header `Authorization: Bearer <token>`.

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
    GET    /api/health                      check the server and database

## How the alerts work

After a product is added, edited or updated, the server checks if its quantity is below its low stock level. If it is, and there is no open alert for that product, a new alert is created. When the product goes back above the level the alert is closed, so the same product never has two alerts at once.

## Database

There are four tables: users, products, stock_updates and alerts. The full definition is in `docs/schema.sql`.

## Progress

Done: planning, database design, backend, landing page.
Still to do: login and register pages, profile page, dashboard, testing, deployment.
