# Result Analyzer – setup guide

A web app for analysing exam result sheets (PDF or Excel). Staff sign in with their own accounts, the exam cell uploads results once, and everyone else sees the same analysis.

## What you need

- **One computer that stays on** while people use it, such as the exam-cell PC or a college server. Windows, Mac or Linux all work.
- **Node.js 22.13 or newer** (free). Download the "LTS" version from https://nodejs.org and install it with the default options.
- Nothing else. The app uses no extra packages and needs no internet.

## Start it

**Quickest (Mac):** double-click **Run Result Analyzer** on the Desktop. It runs `npm run dev` (rebuilds the app, then starts the server) and opens http://localhost:3000 when it's ready. Keep the Terminal window open; close it to stop. Double-clicking again while it runs just opens the browser.

From a terminal in this folder: `npm run dev` (rebuild + start) or `npm start` (start only).

| On | Do this |
|---|---|
| Windows | Double-click **`start-windows.bat`** |
| Mac | Double-click **`start-mac.command`**. The first time, right-click it → Open. |
| Any | In a terminal in this folder: `node server/server.js` |

The window shows addresses like these:

```
Result Analyzer running.
  On this computer:  http://localhost:3000
  On the network:    http://192.168.1.25:3000
```

- On the same computer, open **http://localhost:3000**.
- Other staff on the college network open the **"On the network"** address in their browser.
- Keep the window open. Closing it stops the app.

If other computers can't connect, allow Node.js through the firewall. On Windows, click **Allow access** when the firewall asks.

## First sign-in

1. The first time the app opens, it asks you to **create the admin account** (name, username, password). Keep this password safe.
2. Go to **Users & activity** → **Add a user** for each staff member and choose a role:
   - **Admin**: everything, including managing users.
   - **Exam cell**: upload and delete result sets, edit subject names and pass rules.
   - **Viewer** (HoDs, faculty): view and export only.
3. The app shows a **temporary password** for each new user. Give it to them. They must choose their own password at first sign-in.

## Everyday use

- **Upload results** (Exam cell or Admin): drop the result PDF or Excel file in, check the green extraction report, adjust the title and batch, then click **Save for everyone**.
- Everyone picks a result set from the list at the top, then uses Overview, Passed or Failed students, Subject-wise, Toppers, and so on.
- Fill in **Subject names & rules** once. The names are shared with everyone.
- **My account** (your name at top right): change your password or sign out.

## Data and backups

- Everything is stored in one file: **`data/result-analyzer.db`**.
- **Back it up regularly**, for example by copying the `data` folder to a pen drive or shared drive after each upload. To restore, stop the app, put the file back, and start it again.
- Uploaded PDFs are not stored, only the extracted marks.

## Security notes

- Passwords are stored as salted scrypt hashes, never as plain text.
- After 5 wrong passwords, that username is locked for 15 minutes from that computer.
- Sessions end after 12 hours of no use. Disabling a user signs them out immediately.
- The **Activity log** (Admin) records sign-ins, failed sign-ins, uploads, deletions and changes.
- Inside the college network, plain `http://` is acceptable. **Don't put the app on the open internet without HTTPS.** If you host it online, put it behind an HTTPS proxy (for example Caddy or nginx) and start it with `SECURE_COOKIE=1 TRUST_PROXY=1 node server/server.js --host=127.0.0.1`.

## Options

```
node server/server.js --port=8080            # use a different port
node server/server.js --data=D:\ResultData   # keep the database somewhere else
node server/server.js --host=127.0.0.1       # only this computer can open it
```

Environment variables `PORT`, `HOST`, `DATA_DIR`, `SESSION_HOURS`, `SECURE_COOKIE=1` and `TRUST_PROXY=1` work too.

**Forgot the only admin password?** Stop the app and run `node server/reset-admin.js <username>`. It prints a new temporary password for that account.

## For developers

- `src/`: the web app (`parser.js` extraction, `analysis.js` rules and statistics, `app.js` screens, `template.html` page).
- `lib/`: pdf.js and SheetJS, bundled locally.
- `server/server.js`: the API, sign-in and SQLite storage.
- After changing anything in `src/`, run `node build.js` to rebuild `public/`.
- **Website (GitHub Pages):** `index.html` is a single-file copy of the same app that runs without the server (no sign-in, and nothing is saved: uploads stay in the open tab and are gone when it is closed or reloaded). After changing anything in `src/` or `lib/`, run `node build-pages.js`, then commit and push `index.html`. `pages/local-api.js` stands in for the server's `/api` inside the browser.
- `Result Analyzer.html` is the earlier single-file offline version (no sign-in, data kept in the browser).
