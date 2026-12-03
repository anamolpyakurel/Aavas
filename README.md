# Aavas: Hostels, Flats and Rooms in Kathmandu

A full-stack web application where people in Kathmandu can find a hostel, flat or room directly from the owner, with no broker commission. Deposits are held in an escrow-style flow until the tenant confirms move-in.

## Description

Finding a place to rent in Kathmandu usually means paying a broker and handing over a deposit before you have seen the place. Aavas tackles both problems:

- Owners list their own hostels, flats and rooms, so there is no broker in the middle.
- Every owner is checked by an admin before they can publish, and listings get a **Verified** badge once approved.
- A tenant visits the place first. The deposit is held in escrow and only goes to the owner when the tenant confirms move-in. If the place does not match the listing, the tenant can cancel for a full refund.

The project has three kinds of users (tenant, landlord, admin), a MySQL database, a Node.js API, and a support chat assistant.

## Features

**Tenants**
- Search by landmark, filter by neighbourhood, property type and maximum rent, and sort by price or rating
- Save places to a shortlist and compare up to three side by side
- Open a listing to see details, amenities and house rules
- Book a visit for a chosen date and time
- Reserve with an escrow deposit, then confirm move-in, cancel and refund, or report a problem
- Sign up and sign in with a username, email or mobile number

**Landlords**
- Landlord Hub with live totals: active listings, deposits held in escrow, released payouts and open beds
- Publish new hostels, flats and rooms, adjust the number of open beds, and remove listings
- See booking requests for their own places
- Request landlord access, which an admin must approve

**Admin console**
- Overview with platform numbers
- Approve or decline landlord requests (an approved request upgrades the account)
- Verify, unverify or remove listings
- User directory with search, promote to landlord, revoke, and remove
- Escrow ledger: release a deposit to the owner or refund the tenant, including disputed bookings

**Support assistant (Asha)**
- A chat widget on every page that answers questions about escrow, cancellations, visits and landlord access
- Finds listings from plain sentences such as "girls hostel in Sanepa under 13000"
- Rule-based (keyword matching), not a connected AI model

**Security and usability**
- Passwords are hashed with bcrypt and sessions use an HTTP-only cookie
- The server checks the user's role on every action, so tenants cannot do admin or landlord things
- Sign-in attempts are rate limited
- Light and dark mode, keyboard navigation, readable text sizes and large tap targets
- Works on desktop and mobile screens

## Technologies Used

| Area | Technology |
| :--- | :--- |
| Front end | HTML5, CSS3, vanilla JavaScript (one stylesheet and one script) |
| Back end | Node.js, Express |
| Database | MySQL 8 (`mysql2` driver) |
| Security | `bcryptjs`, `cookie-parser`, session cookies |
| Configuration | `dotenv` (`.env` file) |
| Tools | Git and GitHub, MySQL Workbench, VS Code |

## How to Run

**You need:** Node.js (LTS version) and a running MySQL 8 server.

1. Download or clone this repository and open a terminal in the project folder.
2. Copy `.env.example` to a new file named `.env` and fill in your MySQL details:
   ```
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=your_mysql_user
   DB_PASSWORD=your_mysql_password
   PORT=3000
   ```
3. Install the dependencies:
   ```
   npm install
   ```
4. Start the server:
   ```
   npm start
   ```
5. Open **http://localhost:3000** in your browser.

On the first start the server creates a database called `aavas` with all its tables (from `schema.sql`) and adds starter data. Do not open the HTML files directly. They need the server.

> On Windows PowerShell, if `npm` is blocked by the execution policy, use Command Prompt instead.

## Starter Accounts

Sign in with a username, email or mobile number.

| Role | Username | Password |
| :--- | :--- | :--- |
| Admin | `admin` | `admin-password` |
| Landlord | `landlord1`, `landlord2`, `landlord3` | `landlord1-password`, `landlord2-password`, `landlord3-password` |
| Tenant | `user1`, `user2`, `user3` | `user1-password`, `user2-password`, `user3-password` |

The admin console also has a **Reset demo data** button that restores this starter data.

## Project Structure

```
aavas/
├── public/                 the website
│   ├── index.html          marketplace, saved, bookings and landlord hub
│   ├── login.html          tenant sign in
│   ├── signup.html         tenant sign up and landlord request
│   ├── landlord-login.html landlord sign in
│   ├── admin.html          admin console
│   ├── css/style.css       all styles (colours and sizes at the top)
│   └── js/main.js          all front-end code, in labelled sections
├── server/
│   ├── index.js            Express API and database setup
│   └── seed-data.js        starter data
├── schema.sql              database tables
├── package.json            dependencies and the npm start command
└── .env.example            template for your private settings
```

## Database

Tables in the `aavas` database: `users`, `sessions`, `listings`, `bookings`, `visits`, `landlord_requests` and `saved_listings`. Bookings keep their history even if a listing or account is removed.

## Limitations

This is a student project, so some parts are simulated:

- **Escrow and eSewa are a simulation.** No real money moves. Real payments would need the eSewa merchant API.
- **The support assistant is rule-based.** It matches keywords. It is not a connected AI model.
- **Starter accounts use simple passwords** and are listed above. Change them before putting the site online.
- Listing pictures are generated illustrations, not uploaded photos.

## Author

Anamol Pyakurel
