// Builds index.html: a single-file version of the app for GitHub Pages.
// It runs the same screens as the server version (src/), but with no server:
// a small stand-in (pages/local-api.js) answers the app's /api calls inside the browser,
// and nothing is saved: uploads stay in the tab's memory until it is closed or reloaded.
//
// After changing anything in src/ or lib/, run:   node build-pages.js
// then commit and push index.html in GitHub Desktop.
const fs = require('fs'), path = require('path');
const d = __dirname;
const read = f => fs.readFileSync(path.join(d, f), 'utf8');

// Wording that only makes sense with a shared server.
const TEXT = [
  ['then save it so everyone can see it.', 'then open the analysis. Nothing is saved or sent anywhere.'],
  ['Save for everyone', 'Open analysis (not saved)'],
  ["s.textContent = 'Saving…'", "s.textContent = 'Opening…'"],
  ['Saved. Everyone can now see these results.', 'Opened in this tab only. Nothing is saved: download your Excel before closing.'],
  ['for everyone? This cannot be undone.', 'from this tab? This cannot be undone.'],
  ['No results saved yet', 'No results open'],
  ['Names are shared with every user of the system.', 'Names and rules are kept in this tab only.'],
  ['\n  boot();', '\n  window.RAReload = enterApp;\n  boot();'],
];
let app = read('src/app.js');
for (const [from, to] of TEXT) {
  if (!app.includes(from)) throw new Error(`Text not found in src/app.js: "${from}" (update TEXT in build-pages.js)`);
  app = app.split(from).join(to);
}

const scripts = {
  'pdf.min.js': read('lib/pdf.min.js'),
  'pdf.worker.min.js': read('lib/pdf.worker.min.js'),
  'xlsx.full.min.js': read('lib/xlsx.full.min.js'),
  'parser.js': read('src/parser.js'),
  'analysis.js': read('src/analysis.js'),
  'xlsxstyle.js': read('src/xlsxstyle.js'),
  'workbook.js': read('src/workbook.js'),
  'app.js': read('pages/local-api.js') + '\n' + app,
};
const inline = code => '<script>\n' + code.replace(/<\/script/gi, '<\\/script') + '\n</script>';

let html = read('src/template.html');
for (const [name, code] of Object.entries(scripts)) {
  const tag = `<script src="js/${name}"></script>`;
  if (!html.includes(tag)) throw new Error(`src/template.html has no ${tag}`);
  html = html.replace(tag, () => inline(code));
}
// The account menu (password, sign out) has no meaning without a server.
html = html.replace('</head>', '<style>#btnUser{display:none!important}#webNotice,#webOld{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:9px 26px 9px 106px;font-size:13px;background:var(--accent-soft);border-bottom:1px solid var(--border)}#webOld{background:var(--warn-bg);color:var(--warn-ink)}#webNotice .btn:first-of-type,#webOld .btn:first-of-type{margin-left:auto}@media (max-width:820px){#webNotice,#webOld{padding:9px 14px}}@media print{#webNotice,#webOld{display:none}}</style>\n</head>');

fs.writeFileSync(path.join(d, 'index.html'), html);
console.log('Built index.html (' + Math.round(html.length / 1024) + ' KB). Commit and push it to update the website.');
