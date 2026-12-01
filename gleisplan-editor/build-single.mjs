// Erzeugt eine einzelne, eigenständige HTML-Datei (ohne Server/Module): node build-single.mjs
// Jedes Modul wird in eine Funktion gewickelt; import/export werden in Objekt-Zugriffe übersetzt.
import fs from 'node:fs';
const ORDER = ['geometry', 'symbols', 'model', 'ops', 'autolabel', 'zusatz', 'validator', 'renderer', 'palette', 'export', 'fahrplan', 'bildfahrplan', 'bausteine', 'bauplan', 'fixes', 'report', 'demo', 'fahrplan-ui', 'bausteine-ui', 'bauplan-ui', 'app'];
let out = '';
for (const name of ORDER) {
  let src = fs.readFileSync(`src/${name}.js`, 'utf8');
  const exports = [];
  src = src.replace(/^import\s+\{([^}]*)\}\s+from\s+'\.\/([\w-]+)\.js';?/gm, (_, names, mod) =>
    `const {${names.split(',').map((n) => n.trim()).filter(Boolean).map((n) => n.replace(/\s+as\s+/, ': ')).join(', ')}} = __m['${mod}'];`);
  src = src.replace(/^import\s+\*\s+as\s+(\w+)\s+from\s+'\.\/([\w-]+)\.js';?/gm, (_, ns, mod) => `const ${ns} = __m['${mod}'];`);
  src = src.replace(/^export\s+(async\s+)?function\s+(\w+)/gm, (_, a, n) => { exports.push(n); return `${a || ''}function ${n}`; });
  src = src.replace(/^export\s+const\s+(.*)$/gm, (line, rest) => {
    const first = /^(\w+)/.exec(rest)[1]; exports.push(first);
    const tail = rest.replace(/^\w+\s*=/, '').replace(/\/\/.*$/, '');   // weitere Deklaratoren nur bei einfachen Literalen (export const S = 24, B = 16;)
    if (!/[()\[\]{}>`'"]/.test(tail)) for (const m of tail.matchAll(/,\s*(\w+)\s*=/g)) exports.push(m[1]);
    return 'const ' + rest;
  });
  src = src.replace(/^export\s+\{([^}]*)\};?/gm, (_, names) => { names.split(',').map((n) => n.trim()).filter(Boolean).forEach((n) => exports.push(n)); return ''; });
  out += `__m['${name}'] = (() => {\n${src}\nreturn { ${[...new Set(exports)].join(', ')} };\n})();\n`;
}
const html = fs.readFileSync('index.html', 'utf8')
  .replace(/<link rel="stylesheet" href="css\/style.css">/, () => `<style>\n${fs.readFileSync('css/style.css', 'utf8')}\n</style>`)
  .replace(/<script type="module" src="src\/app.js"><\/script>/, () => `<script>\nconst __m = {};\n${out}\n</script>`);
fs.writeFileSync('gleisplan-editor.html', html);
console.log('gleisplan-editor.html:', Math.round(html.length / 1024), 'KB');
