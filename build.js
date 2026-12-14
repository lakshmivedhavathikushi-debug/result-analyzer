// Builds the web app into public/ (served by server/server.js).
// Each script gets a ?v=<hash> stamp so browsers pick up new versions straight after an update.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const d = __dirname, out = path.join(d, 'public'), js = path.join(out, 'js');
fs.mkdirSync(js, { recursive: true });
let html = fs.readFileSync(path.join(d, 'src/template.html'), 'utf8');
for (const f of ['lib/pdf.min.js', 'lib/pdf.worker.min.js', 'lib/xlsx.full.min.js', 'src/parser.js', 'src/analysis.js', 'src/xlsxstyle.js', 'src/workbook.js', 'src/app.js']) {
  const name = path.basename(f), buf = fs.readFileSync(path.join(d, f));
  fs.writeFileSync(path.join(js, name), buf);
  const v = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 10);
  html = html.replace(`src="js/${name}"`, `src="js/${name}?v=${v}"`);
}
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('Built public/ – start the server with:  node server/server.js');
