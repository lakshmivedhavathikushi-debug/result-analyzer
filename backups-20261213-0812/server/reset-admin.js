/* Emergency password reset, run on the server computer only:
 *   node server/reset-admin.js <username> [--data=DIR]
 * Sets a new temporary password (user must change it at next sign-in), re-enables the account, makes it an admin. */
'use strict';
const path = require('node:path'), crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const args = process.argv.slice(2);
const username = args.find(a => !a.startsWith('--'));
const dataArg = args.find(a => a.startsWith('--data='));
const dir = dataArg ? path.resolve(dataArg.slice(7)) : process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data');
if (!username) { console.log('Usage: node server/reset-admin.js <username> [--data=DIR]'); process.exit(1); }
const db = new DatabaseSync(path.join(dir, 'result-analyzer.db'));
const u = db.prepare('SELECT id, username FROM users WHERE username = ?').get(username);
if (!u) { console.log(`No user "${username}". Users: ` + db.prepare('SELECT username FROM users').all().map(r => r.username).join(', ')); process.exit(1); }
const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let pw = ''; while (!(/[A-Za-z]/.test(pw) && /\d/.test(pw))) pw = Array.from(crypto.randomBytes(12), b => chars[b % chars.length]).join('');
const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(pw, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
db.prepare("UPDATE users SET pw_hash = ?, pw_salt = ?, must_change = 1, active = 1, role = 'admin' WHERE id = ?").run(hash, salt, u.id);
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
db.prepare("INSERT INTO audit (username, action, detail) VALUES (?, 'admin-reset', 'Password reset from the server console')").run(u.username);
console.log(`Temporary password for ${u.username}: ${pw}\nSign in with it and choose a new password.`);
