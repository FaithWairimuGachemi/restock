# Restock wireframes

Key: [ Button ]   [______] text box   (LOW) red label   (OK) green label

## Site map

    Landing page
        |
    Login / Register  -->  Dashboard  -->  Profile
                              |
                              +-- Alerts (a section on the dashboard)
                              |
                              +-- Sales report

- Logged out visitors can only see the landing page and the login/register page.
- The dashboard and profile send you to login if you are not logged in.
- If the session runs out, the user goes to login with the message "Session expired. Please log in again."
- Each owner only sees their own products and alerts.

## 1. Landing page (logged out)

    +--------------------------------------------------------------+
    |  Restock                                  [Login] [Register] |
    +--------------------------------------------------------------+
    |                                                              |
    |           Keep track of your shop's stock                    |
    |                                                              |
    |   Add your products, record what you sold at the end of      |
    |   the day, and Restock warns you when something is low.      |
    |                                                              |
    |        [ Create an account ]      [ Log in ]                 |
    |                                                              |
    +--------------------------------------------------------------+
    |  Track your stock | Low stock alerts |  Search               |
    +--------------------------------------------------------------+
    |                       Restock, 2026                          |
    +--------------------------------------------------------------+

## 1b. Landing page (logged in)

    +--------------------------------------------------------------+
    | Restock  Dashboard  Sales  [__Search__]  Alerts 2  (S)  Logout |
    +--------------------------------------------------------------+
    |                                                              |
    |              Welcome back, shop1!                            |
    |           2 products are low on stock.                       |
    |                                                              |
    |        [ Go to dashboard ]    [ View alerts ]                |
    |                                                              |
    +--------------------------------------------------------------+

- (S) is the profile icon. It shows the first letter of the username and links to the profile page.
- With no alerts the page says "None of your products are low on stock." and the View alerts button is hidden.
- Pressing Enter in the search box opens the dashboard filtered by that text.

## 2. Login and Register

    +--------------------------------------------------------------+
    |  Restock                                  [Login] [Register] |
    +--------------------------------------------------------------+
    |                 +---------------------------+                |
    |                 |  [ Login ]    Register    |                |
    |                 |---------------------------|                |
    |                 |  Email                    |                |
    |                 |  [______________________] |                |
    |                 |  Password                 |                |
    |                 |  [______________________] [Show]           |
    |                 |                           |                |
    |                 |  [        Log in        ] |                |
    |                 |                           |                |
    |                 |  Error: Invalid email or  |                |
    |                 |  password.                |                |
    |                 +---------------------------+                |
    +--------------------------------------------------------------+

Register tab:

    |                 |    Login    [ Register ]  |
    |                 |---------------------------|
    |                 |  Username                 |
    |                 |  [______________________] |
    |                 |  Email                    |
    |                 |  [______________________] |
    |                 |  Password (8+ characters) |
    |                 |  [______________________] [Show]
    |                 |  Confirm password         |
    |                 |  [______________________] |
    |                 |  [    Create account    ] |

- The page opens on the Register tab when the address ends in #register.
- After registering, show "Account created. Please log in." and switch to the Login tab.
- After logging in, go to the dashboard.
- While waiting for the server the button says "Please wait..." and is disabled.
- "Confirm password" and "Show" are only checked in the browser. The server never gets the confirmation.

Error messages:
- Empty field: Username, email and password are required.
- Bad email: Enter a valid email address.
- Short password: Password must be at least 8 characters.
- Passwords differ: Passwords do not match.
- Already used: Username or email already in use.
- Wrong login: Invalid email or password.

## 3. Profile

    +--------------------------------------------------------------+
    | Restock  Dashboard  Sales  [__Search__]  Alerts 2  (S)  Logout |
    +--------------------------------------------------------------+
    |   My profile                                                 |
    |   +------------------------------------------------+         |
    |   |   Username       shop1                         |         |
    |   |   Email          shop1@test.com                |         |
    |   |   Member since   6 Dec 2026                    |         |
    |   |                                                |         |
    |   |   [ Edit profile ]                             |         |
    |   +------------------------------------------------+         |
    +--------------------------------------------------------------+

Edit mode:

    |   |   Username       [shop1_________________]      |
    |   |   Email          [shop1@test.com________]      |
    |   |                                                |
    |   |   [ Save changes ]    [ Cancel ]               |
    |   |   Error: Username or email already in use.     |

- Save shows "Profile updated." and goes back to the normal view. Cancel throws away the changes.
- Changing the password is not in version 1.

## 4. Inventory dashboard

    +----------------------------------------------------------------------+
    | Restock  Dashboard  Sales  [__Search__]  Alerts 2  (S)  Logout       |
    +----------------------------------------------------------------------+
    |  Total products: 12     Low stock: 2     Out of stock: 0   (optional)|
    +----------------------------------------------------------------------+
    |  [__Search products__]  [ ] Low stock only          [ + Add product ]|
    +----------------------------------------------------------------------+
    |  LOW STOCK ALERTS (2)                                                |
    |  Sugar is low: 15 left (alert level 20)             [ Mark as read ] |
    |  Rice is low: 8 left (alert level 20)               [ Mark as read ] |
    +----------------------------------------------------------------------+
    | Product | Qty | Alert at | Status | Sold today        | Actions     |
    +---------+-----+----------+--------+-------------------+-------------+
    | Flour   |  64 |    20    | (OK)   | [___] [ Update ]  | Edit Delete |
    | Rice    |   8 |    20    | (LOW)  | [___] [ Update ]  | Edit Delete |
    | Sugar   |  15 |    20    | (LOW)  | [___] [ Update ]  | Edit Delete |
    +---------+-----+----------+--------+-------------------+-------------+

- Products are sorted by name.
- The status is LOW when the quantity is below the alert level. If the quantity is 0 the label is (OUT).
- Typing in the search box filters the table straight away. The filtering is done in the browser, on the list that was already loaded.
- If the address has ?search=sugar (from the nav bar search), the search box is filled in with it.
- "Sold today" must be a whole number of 1 or more. [ Update ] takes it away from Qty and refreshes the row and the alerts.
- An alert that has been marked as read stays in the list, greyed out, until the product goes back above its level. Then it disappears.
- The summary line and the "Low stock only" box are extras. They are worked out in the browser from the product list, so the backend does not change.

Add product popup:

    +--------------------------------+
    |  Add product               [X] |
    |--------------------------------|
    |  Name                          |
    |  [__________________________]  |
    |  Quantity in stock             |
    |  [___0______________________]  |
    |  Alert me when below           |
    |  [___20_____________________]  |
    |                                |
    |  Error: You already have a     |
    |  product with that name.       |
    |                                |
    |  [ Save ]        [ Cancel ]    |
    +--------------------------------+

Edit product popup: the same, titled "Edit product", with the current values filled in. The quantity here is for corrections, for example after a delivery. Daily sales go in "Sold today".

Delete popup:

    +--------------------------------+
    |  Delete "Sugar"?               |
    |                                |
    |  Its sales history and alerts  |
    |  will be deleted too. This     |
    |  cannot be undone.             |
    |                                |
    |  [ Delete ]      [ Cancel ]    |
    +--------------------------------+

## 5. Screen states

Loading:

    |  Loading your products...                                    |

New account, no products:

    |                  No products yet.                            |
    |       Add your first product to start tracking stock.        |
    |                   [ + Add product ]                          |

Search with no match:

    |     No products match "xyz".        [ Clear search ]         |

No alerts:

    |  LOW STOCK ALERTS                                            |
    |  None of your products are low on stock.                     |

Could not load:

    |  Error: Could not load your products.   [ Try again ]        |

Messages after an action (a small banner at the top that disappears after a few seconds):
- Product added: Product added.
- Product edited: Product updated.
- Product deleted: Product deleted.
- Stock updated: Sugar updated: 15 left.
- Stock update goes below the level: Sugar updated: 15 left. Low stock alert created.
- Selling more than we have: Only 15 in stock. You can't sell 100.
- Bad number: Quantity sold must be a whole number greater than 0.

## 6. Phone layout (under 600 px wide)

The nav bar puts the logo and alerts on the first row, the search box on its own row, and the links below it.

    +------------------------+
    | Restock    Alerts 2 (S)|
    | [__Search products___] |
    | Dashboard   Logout     |
    +------------------------+
    | [ + Add product ]      |
    | [ ] Low stock only     |
    +------------------------+
    | Alerts (2)             |
    +------------------------+
    | Sugar            (LOW) |
    | 15 in stock            |
    | Alert at 20            |
    | Sold today             |
    | [____] [ Update ]      |
    | [ Edit ]  [ Delete ]   |
    +------------------------+
    | Rice             (LOW) |
    | ...                    |
    +------------------------+

- The table turns into one card per product.
- Popups take the full width of the screen.
- Buttons are at least 40 px tall so they are easy to tap.

## 7. Sales report

    +----------------------------------------------------------------------+
    | Restock  Dashboard  Sales  [__Search__]  Alerts 2  (S)  Logout       |
    +----------------------------------------------------------------------+
    |  Sales report                                      Period            |
    |  21 units sold in the last 7 days.                 [Last 7 days  v]  |
    +----------------------------------------------------------------------+
    | #  | Product | Units sold      | Days with | In stock | Stock lasts   |
    |    |         |                 | sales     | now      | (estimate)    |
    +----+---------+-----------------+-----------+----------+---------------+
    | 1  | Oil     | 10 [==========] | 1         | 0        | Out of stock  |
    | 2  | Sugar   |  8 [========  ] | 1         | 42       | About 36 days |
    | 3  | Rice    |  2 [==        ] | 1         | 28       | About 98 days |
    +----+---------+-----------------+-----------+----------+---------------+
    |  No sales in this period                                             |
    |  These products did not sell. You may not need to restock them soon. |
    |  [ Flour ]  [ Salt ]                                                 |
    +----------------------------------------------------------------------+
    |  The estimate divides the stock you have now by the average units    |
    |  sold per day in this period. It is a guide, not a promise.          |
    +----------------------------------------------------------------------+

- The period can be 7, 30 or 90 days. Today counts as the first day.
- Products are sorted by units sold, highest first. The bar is relative to the best seller.
- "Stock lasts" is the stock now divided by the average sold per day. It says "Out of stock" at 0, "Less than a day" when it is under a day, and "More than a year" above 365 days.
- Products with no sales in the period are listed underneath, not in the table.
- A new account shows "No products yet." with a button to the dashboard.
- If there are products but no sales, the page says "No sales recorded in the last 7 days. Use "Sold today" on the dashboard to record sales."
- On a phone the table turns into one card per product, like the dashboard.

## Decisions

- Alerts are shown as a section on the dashboard and a count in the nav bar.
- The search box is in the nav bar when logged in, and also on the dashboard.
- "Sold today" is one box for each product row.
- Products have a name, quantity and alert level only. No price or category in version 1.
- The sales report is read only and uses the sales already saved by "Sold today".
- Not in version 1: password change, forgot password, email or SMS alerts.