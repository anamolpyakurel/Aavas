# Aavas: Kathmandu hostels, flats and rooms (Node + MySQL)

A browser cannot talk to MySQL directly, so this project has a small Node server (`server/`) that sits between the website (`public/`) and your MySQL database.

## Set up (about 5 minutes)

1. Install **Node.js** (LTS) from https://nodejs.org if you do not have it.
2. Make sure your MySQL server is running (the one in Workbench: `localhost:3306`).
3. In this folder, copy `.env.example` to a new file named `.env`, then open it and type your MySQL password after `DB_PASSWORD=`. `DB_USER` is set to `Anamol`; change it if your MySQL user is different.
4. Open a terminal in this folder and run:
   ```
   npm install
   npm start
   ```
5. Open **http://localhost:3000** in your browser. Do not open the HTML files directly. They need the server.

On first start the server creates a database called `aavas` with all its tables (from `schema.sql`) and fills it with starter data. Refresh the schema in Workbench to see it.

## Starting accounts

Sign in with a username, email or mobile number. Passwords are stored hashed (bcrypt) in MySQL.

| Role | Name | Username | Password |
| :--- | :--- | :--- | :--- |
| Admin | Anamol Pyakurel | `admin` | `admin-password` |
| Landlord | Landlord 1 / 2 / 3 | `landlord1` / `landlord2` / `landlord3` | `landlord1-password` etc. |
| User | User 1 / 2 / 3 | `user1` / `user2` / `user3` | `user1-password` etc. |

Change these starter accounts in `server/seed-data.js` before the first run, or use the admin console's **Reset demo data** button to re-create them.

## Design

The interface follows Apple's Human Interface Guidelines principles: 17 px body text (13 px minimum), 44 px tap targets, visible 3:1 form borders, text contrast of 6:1 or better, light and dark appearance, reduced-motion and reduced-transparency support, keyboard focus rings and a skip link. Colours and sizes live at the top of `public/css/style.css`.

## Folders

- `public/` is the website: five HTML pages, one stylesheet (`css/style.css`) and one script (`js/main.js`)
- `server/index.js` is the API (login, listings, escrow bookings, admin actions) and `server/seed-data.js` is the starter data
- `schema.sql` defines the tables: users, sessions, listings, bookings, visits, landlord_requests, saved_listings

`main.js` is split into labelled sections (helpers, data, marketplace, sign in, admin, support chat), and each page only runs the part it needs. `style.css` is split the same way, with all colours and sizes at the top.

## Support assistant (Asha)

A chat widget on every page. It runs in the browser by matching keywords. To use a real AI model, add an API route to `server/index.js` that calls the model with your key kept in `.env`, then call it from `reply()` in `public/js/main.js`.

## Before going live

- Set `COOKIE_SECURE=1` in `.env` and serve the site over HTTPS.
- The escrow flow is a simulation. Real money needs the eSewa merchant API.
- Never upload `.env` or share your database password.
