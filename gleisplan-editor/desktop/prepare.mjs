// Erzeugt aus dem Editor die Einzeldatei und legt sie als app/index.html ab (Icon wird mitkopiert).
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), editor = path.join(here, '..');
execFileSync(process.execPath, ['build-single.mjs'], { cwd: editor, stdio: 'inherit' });
fs.mkdirSync(path.join(here, 'app'), { recursive: true }); fs.mkdirSync(path.join(here, 'build'), { recursive: true });
fs.copyFileSync(path.join(editor, 'gleisplan-editor.html'), path.join(here, 'app', 'index.html'));
fs.copyFileSync(path.join(editor, 'icons', 'icon-512.png'), path.join(here, 'build', 'icon.png'));
console.log('desktop/app/index.html bereit');
