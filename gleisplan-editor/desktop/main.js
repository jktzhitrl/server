// Electron-Hülle: lädt den Editor (eine HTML-Datei) in einem Fenster. Kein Netzwerkzugriff nötig.
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('node:path'), fs = require('node:fs');

if (!app.requestSingleInstanceLock()) app.quit();
let win = null, pendingFile = process.argv.slice(app.isPackaged ? 1 : 2).find((a) => /\.json$/i.test(a) && fs.existsSync(a));

function openFileInWindow(file) {
  if (!win || !file) return;
  try { const txt = fs.readFileSync(file, 'utf8'); win.webContents.executeJavaScript(`window.__gpOpenText && window.__gpOpenText(${JSON.stringify(txt)}, ${JSON.stringify(path.basename(file))})`); }
  catch (e) { dialog.showErrorBox('Datei konnte nicht geöffnet werden', String(e.message)); }
}
function create() {
  win = new BrowserWindow({ width: 1500, height: 920, minWidth: 900, minHeight: 600, title: 'Gleisplan-Editor', backgroundColor: '#f4f6f8', show: false,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.once('ready-to-show', () => { win.show(); if (pendingFile) { openFileInWindow(pendingFile); pendingFile = null; } });
  // Externe Links im Standardbrowser, nie im App-Fenster; Druckfenster (PDF) bleiben intern
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) { shell.openExternal(url); return { action: 'deny' }; } return { action: 'allow' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); shell.openExternal(url); } });
  win.on('closed', () => { win = null; });
}
app.on('second-instance', (_e, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); const f = argv.find((a) => /\.json$/i.test(a) && fs.existsSync(a)); if (f) openFileInWindow(f); } });
app.on('open-file', (e, f) => { e.preventDefault(); if (win) openFileInWindow(f); else pendingFile = f; });
app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Datei', submenu: [{ role: 'reload', label: 'Neu laden' }, { type: 'separator' }, { role: 'quit', label: 'Beenden' }] },
    { label: 'Ansicht', submenu: [{ role: 'togglefullscreen', label: 'Vollbild' }, { role: 'resetZoom', label: 'Zoom zurücksetzen' }, { role: 'zoomIn', label: 'Vergrößern' }, { role: 'zoomOut', label: 'Verkleinern' }] },
    { label: 'Hilfe', submenu: [{ label: 'Entwicklerwerkzeuge', role: 'toggleDevTools' }] },
  ]));
  create();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) create(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
