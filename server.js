/* FIRMA Verkaufsberater – Backend
 * Node.js ohne externe Pakete. Start: node server.js  (oder start.bat)
 * Daten: ./data/moebel.sqlite (SQLite-Datenbank, siehe store.js)
 * Sicherung: täglich automatisch nach ./data/backups/ oder in einen eigenen Ordner (Optionen → Datensicherung)
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { open } = require('./store');
const { xlsx } = require('./xlsx');

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const DB_FILE = path.join(DATA, 'moebel.sqlite');
const LEGACY_JSON = path.join(DATA, 'db.json');      // frühere Speicherung, wird beim ersten Start übernommen
const LEGACY_SECRET = path.join(DATA, 'secret.key');
const DEFAULT_BACKUP_DIR = path.join(DATA, 'backups');
const BACKUP_KEEP = 30;
const TOKEN_DAYS = 7;
const MAX_BODY = 15 * 1024 * 1024;

/* ================= Passwörter ================= */
function hashPw(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return 'scrypt$' + salt + '$' + crypto.scryptSync(String(pw), salt, 32).toString('hex');
}
function checkPw(pw, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, salt, h] = stored.split('$');
  const a = crypto.scryptSync(String(pw), salt, 32), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ================= Startdaten ================= */
const DEFAULT_PW = { admin: 'admin', lager: 'lager', sellers: { Anna: '1111', Markus: '2222' } };
const DEMO = [
 {id:'p-lina',sort:1,name:'Boxspringbett Lina',cat:'Betten',art:'bed',price:1290,desc:'Boxspringbett mit Bonell-Unterbau und Taschenfederkern-Matratze.',colors:[{name:'Anthrazit',hex:'#4A4F55',stock:3},{name:'Sand',hex:'#C8B79C',stock:1},{name:'Salbei',hex:'#8FA48C',stock:0},{name:'Navy',hex:'#2F3D5C',price:40,stock:0}],options:[{name:'Liegefläche',values:[{label:'140 × 200',price:0},{label:'160 × 200',price:150},{label:'180 × 200',price:290},{label:'200 × 200',price:420}]},{name:'Härtegrad',values:[{label:'H2 weich',price:0},{label:'H3 mittel',price:0},{label:'H4 fest',price:30}]}],extras:[{label:'Gel-Topper 7 cm',price:189},{label:'Bettkasten',price:249},{label:'LED-Beleuchtung',price:79}]},
 {id:'p-tara',sort:2,name:'Massivholzbett Tara',cat:'Betten',art:'bed',price:890,desc:'Massivholz, geölt, mit Kopfteil.',leadOut:'8–10 Wochen',colors:[{name:'Eiche natur',hex:'#C49A6C',stock:2},{name:'Kernbuche',hex:'#B57E52',stock:0},{name:'Nussbaum',hex:'#6B4A33',price:120,stock:0},{name:'Weiß lackiert',hex:'#ECEBE6',stock:1}],options:[{name:'Liegefläche',values:[{label:'90 × 200',price:-180},{label:'140 × 200',price:0},{label:'160 × 200',price:110},{label:'180 × 200',price:220}]}],extras:[{label:'Lattenrost',price:129},{label:'Nachtkästchen (2 Stk.)',price:298}]},
 {id:'p-tfk7',sort:3,name:'Taschenfederkern TFK 7',cat:'Matratzen',art:'mattress',price:449,desc:'7-Zonen-Taschenfederkern, 24 cm Höhe.',leadOut:'2–3 Wochen',colors:[{name:'Weiß',hex:'#F1F0EB',stock:8},{name:'Hellgrau',hex:'#C9CCCB',stock:2}],options:[{name:'Größe',values:[{label:'90 × 200',price:0},{label:'140 × 200',price:180},{label:'160 × 200',price:260},{label:'180 × 200',price:340}]},{name:'Härtegrad',values:[{label:'H2',price:0},{label:'H3',price:0},{label:'H4',price:40}]}],extras:[{label:'Bezug waschbar 60 °C',price:39},{label:'Allergiker-Bezug',price:59}]},
 {id:'p-kaltschaum',sort:4,name:'Kaltschaum Komfort',cat:'Matratzen',art:'mattress',price:329,desc:'Kaltschaum RG 50, 20 cm, punktelastisch.',leadOut:'2–3 Wochen',colors:[{name:'Weiß',hex:'#F1F0EB',stock:5},{name:'Mint',hex:'#BFD8CC',stock:0}],options:[{name:'Größe',values:[{label:'90 × 200',price:0},{label:'140 × 200',price:140},{label:'160 × 200',price:200},{label:'180 × 200',price:260}]},{name:'Härtegrad',values:[{label:'H2',price:0},{label:'H3',price:0}]}],extras:[{label:'Bezug waschbar 60 °C',price:39}]},
 {id:'p-modul5',sort:5,name:'Regal Modul 5',cat:'Regale',art:'shelf',price:249,desc:'Offenes Regal, 5 Fächer, 190 cm hoch.',colors:[{name:'Weiß',hex:'#EDEDEA',stock:6},{name:'Eiche',hex:'#C29A6B',stock:4},{name:'Schwarz',hex:'#2B2B2B',stock:0}],options:[{name:'Breite',values:[{label:'80 cm',price:0},{label:'120 cm',price:80},{label:'160 cm',price:150}]}],extras:[{label:'Türen (2 Fächer)',price:60},{label:'Wandbefestigung',price:15},{label:'Rückwand',price:35}]},
 {id:'p-oslo',sort:6,name:'Schwebetürenschrank Oslo',cat:'Schränke',art:'wardrobe',price:899,desc:'Zwei Schwebetüren, 236 cm hoch, mit Kleiderstange und Einlegeböden.',colors:[{name:'Weiß',hex:'#ECEBE6',stock:2},{name:'Kaschmir',hex:'#B8AA98',stock:0},{name:'Graphit',hex:'#4B4E52',stock:1},{name:'Eiche',hex:'#BF9566',stock:0}],options:[{name:'Breite',values:[{label:'150 cm',price:0},{label:'200 cm',price:200},{label:'250 cm',price:380}]}],extras:[{label:'Spiegeltür',price:120},{label:'Innenbeleuchtung',price:89},{label:'Schubladen-Einsatz',price:149}]},
 {id:'p-vigo',sort:7,name:'Ecksofa Vigo',cat:'Sofas',art:'sofa',price:1490,desc:'Ecksofa mit Federkern, Bezug Webstoff.',leadOut:'10–12 Wochen',colors:[{name:'Grau',hex:'#7C8086',stock:1},{name:'Petrol',hex:'#2E5E66',stock:0},{name:'Senf',hex:'#C69A3A',stock:0},{name:'Beige',hex:'#CDBFA8',stock:1}],options:[{name:'Ausrichtung',values:[{label:'Ottomane links',price:0},{label:'Ottomane rechts',price:0}]}],extras:[{label:'Schlaffunktion',price:290},{label:'Bettkasten',price:120},{label:'Fleckschutz',price:69}]},
 {id:'p-lund',sort:8,name:'Esstisch Lund',cat:'Tische',art:'table',price:690,desc:'Massivholz-Tischplatte, Metallbeine.',colors:[{name:'Eiche natur',hex:'#C49A6C',stock:2},{name:'Wildeiche',hex:'#A47A4E',stock:0},{name:'Nussbaum',hex:'#6B4A33',price:150,stock:0}],options:[{name:'Größe',values:[{label:'160 × 90',price:0},{label:'180 × 90',price:90},{label:'200 × 100',price:190}]}],extras:[{label:'Ansteckplatte',price:120}]}
];
const DEFAULT_SETTINGS = { firm: 'FIRMA', showStock: true, showLead: true, leadIn: 'jederzeit lieferbar', leadOut: '6–8 Wochen', backupDir: '',
  // Rechnung / Beleg
  invCompany: '', invPhones: '', invEmail: '', invWeb: '', invIban: '', invBic: '', invPayDays: 30, invPayLabel: 'Offene Rechnung',
  invTerms: 'Die gelieferte Ware bleibt bis zur vollständigen Bezahlung Eigentum der Firma. Bei Nichtzahlung verpflichtet sich der Käufer, die Ware unverzüglich und ohne Einwände herauszugeben. Dieses Dokument stellt gleichzeitig einen Kaufvertrag dar.',
  logo: null };
function freshDb() {
  return {
    settings: { ...DEFAULT_SETTINGS },
    auth: {
      admin: hashPw(DEFAULT_PW.admin), lager: hashPw(DEFAULT_PW.lager),
      sellers: Object.entries(DEFAULT_PW.sellers).map(([name, pin], i) => ({ id: 's' + (i + 1), name, hash: hashPw(pin) }))
    },
    products: DEMO, sales: [], events: []
  };
}

const newId = p => p + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
const sortP = a => a.sort((x, y) => (x.sort ?? 999) - (y.sort ?? 999) || x.name.localeCompare(y.name));
const byId = id => db.products.find(p => p.id === id);
const r2 = n => Math.round((+n || 0) * 100) / 100;

/* ================= Lagerstand je Farbe und Größe =================
 * p.stockBy = Name der Eigenschaft (z. B. „Liegefläche“), nach der der Bestand getrennt wird.
 * Dann gilt c.sizes = { '160 × 200': 2, … } und c.stock = Summe aller Größen. */
const sizeOpt = p => p.stockBy ? p.options.find(o => o.name === p.stockBy) : null;
const baseSize = o => (o.values.find(v => !v.price) || o.values[0])?.label;
function sizeOfItem(p, l) {
  const o = sizeOpt(p); if (!o) return '';
  if (l.size && o.values.some(v => v.label === l.size)) return l.size;
  const pre = o.name + ': ', x = (l.opts || []).find(s => s.startsWith(pre));
  const lab = x && x.slice(pre.length);
  return o.values.some(v => v.label === lab) ? lab : baseSize(o);
}
function syncStock(p) {
  const o = sizeOpt(p);
  if (!o) { p.stockBy = ''; p.colors.forEach(c => delete c.sizes); return p; }
  p.colors.forEach(c => {
    const old = c.sizes && typeof c.sizes === 'object' ? c.sizes : { [baseSize(o)]: c.stock || 0 };
    c.sizes = {}; o.values.forEach(v => { c.sizes[v.label] = Math.max(0, Math.round(+old[v.label] || 0)); });
    c.stock = Object.values(c.sizes).reduce((a, b) => a + b, 0);
  });
  return p;
}
/* Ältere Daten: Produkte mit Größen-Eigenschaft bekommen Lagerstand je Größe (Bestand landet bei der Grundgröße) */
function migrateStockBy(products) {
  let n = 0;
  products.forEach(p => {
    if (p.stockBy !== undefined) return;
    const o = p.options.find(o => /größe|liegefläche|breite|maß|ausführung/i.test(o.name));
    p.stockBy = o ? o.name : ''; syncStock(p); if (o) n++;
  });
  return n;
}

/* ================= Datenbank öffnen ================= */
const store = open(DB_FILE);
let firstRun = false, importedJson = false;
if (store.isEmpty()) {
  let src;
  if (fs.existsSync(LEGACY_JSON)) { src = JSON.parse(fs.readFileSync(LEGACY_JSON, 'utf8')); importedJson = true; }
  else { src = freshDb(); firstRun = true; }
  src.settings = { ...DEFAULT_SETTINGS, ...(src.settings || {}) };
  migrateStockBy(src.products || []);
  store.importAll(src, newId);
  store.setMeta('secret', fs.existsSync(LEGACY_SECRET) ? fs.readFileSync(LEGACY_SECRET, 'utf8').trim() : crypto.randomBytes(32).toString('hex'));
  if (importedJson) fs.renameSync(LEGACY_JSON, LEGACY_JSON + '.uebernommen'); // bleibt als Kopie liegen
}
if (!store.getMeta('secret')) store.setMeta('secret', crypto.randomBytes(32).toString('hex'));
const SECRET = store.getMeta('secret');
let db = store.loadAll();
db.settings = { ...DEFAULT_SETTINGS, ...db.settings };

/* Jede Änderung: erst im Speicher, dann in einer Transaktion in die Datenbank.
 * Schlägt das Schreiben fehl, wird der Speicher aus der Datenbank neu geladen – beide bleiben gleich. */
function persist(fn) {
  try { store.tx(fn); }
  catch (e) { db = store.loadAll(); db.settings = { ...DEFAULT_SETTINGS, ...db.settings }; dirtyStock.clear(); throw e; }
}
const dirtyStock = new Set();
function flushStock() { for (const pid of dirtyStock) { const p = byId(pid); if (p) store.putStock(p); } dirtyStock.clear(); }

function stockCell(pid, color, size) {
  const p = byId(pid), c = p?.colors.find(c => c.name === color);
  if (!c) return null;
  const mark = () => dirtyStock.add(pid);
  if (sizeOpt(p)) {
    const s = size && size in (c.sizes || {}) ? size : baseSize(sizeOpt(p));
    return { get: () => c.sizes[s] || 0, add: n => { c.sizes[s] = (c.sizes[s] || 0) + n; c.stock += n; mark(); }, size: s };
  }
  return { get: () => c.stock || 0, add: n => { c.stock = (c.stock || 0) + n; mark(); }, size: '' };
}
/* Lagerware abbuchen bzw. zurückbuchen */
function takeStock(items) {
  const groups = {}, taken = [];
  items.forEach(l => { const p = byId(l.pid); if (!p) return; const k = JSON.stringify([l.pid, l.color, sizeOfItem(p, l)]); groups[k] = (groups[k] || 0) + l.qty; });
  for (const k in groups) {
    const [pid, color, size] = JSON.parse(k), cell = stockCell(pid, color, size);
    if (!cell) continue;
    const take = Math.min(cell.get(), groups[k]);
    if (take > 0) { cell.add(-take); taken.push({ pid, color, size: cell.size, qty: take }); }
  }
  return taken;
}
function returnStock(taken) {
  (taken || []).forEach(t => { const cell = stockCell(t.pid, t.color, t.size); if (cell) cell.add(t.qty); });
}

/* ================= Datensicherung ================= */
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const backupDir = () => db.settings.backupDir || DEFAULT_BACKUP_DIR;
function listBackups(dir) {
  try {
    return fs.readdirSync(dir).filter(f => /^moebel-.*\.sqlite$/.test(f))
      .map(f => { const s = fs.statSync(path.join(dir, f)); return { name: f, size: s.size, at: s.mtime.toISOString() }; })
      .sort((a, b) => (a.at < b.at ? 1 : -1));
  } catch (e) { return []; }
}
function prune(dir) { listBackups(dir).slice(BACKUP_KEEP).forEach(f => { try { fs.unlinkSync(path.join(dir, f.name)); } catch (e) {} }); }
function writeBackup(dir, name) {
  const target = path.join(dir, name);
  if (fs.existsSync(target)) fs.unlinkSync(target);
  store.backupTo(target); prune(dir);
  return target;
}
function makeBackup(kind) {
  const now = new Date();
  const name = kind === 'auto' ? `moebel-${ymd(now)}.sqlite` : `moebel-${ymd(now)}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}.sqlite`;
  let res;
  try { res = { at: now.toISOString(), file: writeBackup(backupDir(), name), error: null }; }
  catch (e) {
    // eigener Ordner nicht erreichbar (z. B. USB-Stick fehlt) → wenigstens lokal sichern
    let file = null;
    if (backupDir() !== DEFAULT_BACKUP_DIR) { try { file = writeBackup(DEFAULT_BACKUP_DIR, name); } catch (_) {} }
    res = { at: now.toISOString(), file, error: e.message };
    console.error('  Sicherung fehlgeschlagen:', e.message);
  }
  store.setMeta('lastBackup', JSON.stringify(res));
  return res;
}
function autoBackup() {
  if (!fs.existsSync(path.join(backupDir(), `moebel-${ymd(new Date())}.sqlite`))) makeBackup('auto');
}
function backupInfo() {
  let last = null; try { last = JSON.parse(store.getMeta('lastBackup') || 'null'); } catch (e) {}
  return { dir: backupDir(), defaultDir: DEFAULT_BACKUP_DIR, custom: !!db.settings.backupDir, keep: BACKUP_KEEP, last,
    files: listBackups(backupDir()).slice(0, 10), dbFile: DB_FILE, dbSize: store.size() };
}

/* ================= Anmeldung (signierte Tokens) ================= */
function sign(payload) {
  const b = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return b + '.' + crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
}
function verify(token) {
  if (!token || typeof token !== 'string') return null;
  const [b, sig] = token.split('.');
  if (!b || !sig) return null;
  const exp = crypto.createHmac('sha256', SECRET).update(b).digest('base64url');
  if (sig.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(exp))) return null;
  let p; try { p = JSON.parse(Buffer.from(b, 'base64url').toString()); } catch (e) { return null; }
  if (!p.exp || p.exp < Date.now()) return null;
  // Passwortwechsel / gelöschter Verkäufer macht alte Anmeldungen ungültig
  const cur = p.role === 'seller' ? db.auth.sellers.find(s => s.id === p.sellerId)?.hash : db.auth[p.role];
  if (!cur || p.v !== cur.slice(-8)) return null;
  if (p.role === 'seller') p.name = db.auth.sellers.find(s => s.id === p.sellerId).name;
  return p;
}
const tries = new Map();
function tooMany(ip) {
  const now = Date.now(), t = (tries.get(ip) || []).filter(x => now - x < 5 * 60 * 1000);
  tries.set(ip, t);
  return t.length >= 10;
}

/* ================= Rechnen (gleich wie im Frontend) ================= */
function calcSale(rawItems, o) {
  const items = (Array.isArray(rawItems) ? rawItems : []).map(l => {
    const qty = Math.max(1, Math.round(+l.qty || 1)), unit = r2(l.unit), disc = Math.min(100, Math.max(0, +l.disc || 0));
    const list = unit * qty, net = list * (1 - disc / 100);
    return {
      pid: String(l.pid || ''), name: String(l.name || ''), sku: String(l.sku || '').slice(0, 60), color: String(l.color || ''), size: String(l.size || ''),
      opts: (l.opts || []).map(String), extras: (l.extras || []).map(String),
      unit, qty, disc, list, net, lead: String(l.lead || ''), availCls: String(l.availCls || ''), note: String(l.note || '').trim().slice(0, 300),
      cost: itemCost({ pid: l.pid, opts: l.opts })
    };
  });
  const order = {
    customer: String(o.customer || '').slice(0, 300), discType: o.discType === '€' ? '€' : '%', discVal: Math.max(0, +o.discVal || 0),
    delivery: Math.max(0, +o.delivery || 0), depType: o.depType === '%' ? '%' : '€', depVal: Math.max(0, +o.depVal || 0),
    payment: String(o.payment || 'Bar')
  };
  const list = items.reduce((a, b) => a + b.list, 0), sub = items.reduce((a, b) => a + b.net, 0);
  let od = order.discType === '%' ? sub * order.discVal / 100 : order.discVal; od = Math.min(Math.max(od, 0), sub);
  const total = Math.max(sub - od + order.delivery, 0);
  let dep = order.depType === '%' ? total * order.depVal / 100 : order.depVal; dep = Math.min(Math.max(dep, 0), total);
  return {
    items, list, sub, lineDisc: list - sub, orderDisc: od, discount: list - sub + od, delivery: order.delivery, total,
    vat: total - total / 1.2, deposit: dep, rest: total - dep, customer: order.customer, payment: order.payment,
    discLabel: order.discType === '%' && order.discVal ? `${order.discVal} %` : '', order
  };
}

/* ================= Bestellliste (Excel an den Lieferanten) =================
 * Spalten: Firma · Satıcı · Ürün · Model · Renk · Kategori · Adet · Şehir · Ülke · Müşteri İsmi · Sp Tarih · Açıklama
 * (+ Ürün Kodu). Eine Zeile je Verkaufsposition, wird bei jedem Verkauf/Änderung automatisch geschrieben. */
function orderRowsFor(sale) {
  const c = sale.contact || {};
  return sale.items.map((l, i) => {
    const p = byId(l.pid), name = p ? p.name : l.name, sku = l.sku || '';
    const variant = (l.opts || []).map(o => o.split(': ').slice(1).join(': ')).find(Boolean) || '';
    const short = variant.split(' · ')[0].replace(/ × /g, 'x');
    let product = '', model = name, category = short || '-', note = l.note || '';
    if (isMattress(p, name) && !/matratze/i.test(name)) {
      product = 'Matratze'; model = name; // Produkt in der Kategorie Matratzen
    } else {
      // „Serie Teil …“ → Model = Serie, Ürün = Teil
      const m = name.match(/^(\S+)\s+(.*)$/);
      if (m) { model = m[1]; product = m[2]; }
    }
    // Maß im Namen („Matratze 90 × 200 cm“) → Kategori „90x200“, Ürün ohne Maß
    const sz = category === '-' && `${product} ${model}`.match(/(\d{2,3}) × (\d{3})(?: cm)?/);
    if (sz) { category = `${sz[1]}x${sz[2]}`; product = product.replace(sz[0], '').trim(); model = model.replace(sz[0], '').trim(); }
    const color = (l.color || '').replace(/^Standard$/, '');
    return { firm: db.settings.orderFirm || db.settings.firm || '', seller: sale.sellerName || '', product, model, color, category, qty: l.qty,
      city: c.city || '', country: c.country || '', customer: (sale.customer || '').trim(), date: sale.date, note, sku };
  });
}
/* erledigt = letzter Status „Geliefert“/„Abgeholt“ und nichts mehr offen */
function saleDone(s) {
  const ev = db.events.filter(e => e.saleId === s.id);
  const st = ev.find(e => e.type === 'status'); // Liste ist neueste zuerst
  const paid = (+s.deposit || 0) + ev.filter(e => e.type === 'pay').reduce((a, e) => a + (+e.amount || 0), 0);
  return !!st && ['Geliefert', 'Abgeholt'].includes(st.status) && (+s.total || 0) - paid <= 0.005;
}
const writeOrderRows = sale => store.putOrderRows(sale.id, orderRowsFor(sale));
/* Matratzen: Kategorie „Matratzen“, Matratzen-Illustration oder „Matratze“ im Namen */
const isMattress = (p, name) => !!(p && (p.cat === 'Matratzen' || p.art === 'mattress')) || /matratze|yatak/i.test(name || '');
const isMattressRow = r => /matratze|yatak|mattress/i.test(`${r.product} ${r.model}`);
function orderXlsx() {
  const columns = [['Firma', 14], ['Satıcı', 12], ['Ürün', 16], ['Model', 14], ['Renk', 20], ['Kategori', 12], ['Adet', 7], ['Şehir', 12], ['Ülke', 12],
    ['Müşteri İsmi', 26], ['Sp Tarih', 12], ['Açıklama', 36], ['Ürün Kodu', 16]].map(([title, width]) => ({ title, width }));
  // Stornierte Verkäufe kommen nicht in die Excel-Datei (nur in der Ansicht im Programm einblendbar).
  // Matratzen stehen auf einem eigenen Blatt.
  const toRow = r => ({ cells: [r.firm, r.seller, r.product, r.model, r.color, r.category, r.qty, r.city, r.country, r.customer, { date: new Date(r.date) }, r.note, r.sku] });
  const all = store.orderRows().filter(r => !r.cancelledAt);
  return xlsx({ sheets: [
    { name: 'Möbel', columns, rows: all.filter(r => !isMattressRow(r)).map(toRow) },
    { name: 'Matratzen', columns, rows: all.filter(isMattressRow).map(toRow) }
  ] });
}

/* ================= Live-Aktualisierung (Server-Sent Events) ================= */
const clients = new Set();
function broadcast(...cols) {
  const msg = `event: change\ndata: ${JSON.stringify(cols)}\n\n`;
  for (const c of clients) { if (cols.some(x => c.cols.includes(x))) c.res.write(msg); }
}
setInterval(() => { for (const c of clients) c.res.write(': ping\n\n'); }, 25000);

/* ================= Sicht pro Rolle ================= */
const can = {
  sales: r => r === 'seller' || r === 'admin',
  products: r => r === 'lager' || r === 'admin',
  admin: r => r === 'admin'
};
const colsFor = r => ['products', 'settings', ...(can.sales(r) ? ['sales', 'events'] : []), ...(r === 'admin' ? ['orders'] : [])];
/* Fotos nicht in der Produktliste mitschicken, sondern als eigene Adresse (/img/<id>?v=…), die das Gerät zwischenspeichert */
const imgVer = p => p._v || (p._v = crypto.createHash('md5').update(p.img).digest('hex').slice(0, 10));
/* Einkaufspreise sieht nur der Admin */
const pubProduct = (p, role) => {
  const { _v, ...o } = p; o.img = p.img ? `/img/${encodeURIComponent(p.id)}?v=${imgVer(p)}` : null;
  if (role !== 'admin') { delete o.cost; o.options = o.options.map(op => ({ ...op, values: op.values.map(({ cost, ...v }) => v) })); }
  return o;
};
const pubProducts = role => db.products.map(p => pubProduct(p, role));
const pubSale = (s, role) => role === 'admin' ? s : { ...s, items: s.items.map(({ cost, ...l }) => l) };
const pubSales = role => db.sales.map(s => pubSale(s, role));
/* Einkaufspreis einer Verkaufsposition (je Stück) aus den aktuellen Produktdaten: Produkt + gewählte Varianten */
function itemCost(l) {
  const p = byId(l.pid); if (!p) return null;
  let known = p.cost != null, c = p.cost || 0;
  for (const o of p.options) {
    const pre = o.name + ': ', s = (l.opts || []).find(x => x.startsWith(pre)), v = s && o.values.find(v => v.label === s.slice(pre.length));
    if (v && v.cost != null) { known = true; c += v.cost; }
  }
  return known ? r2(c) : null;
}
/* Logo nicht mitschicken, sondern als /logo?v=… (wird auf den Geräten zwischengespeichert) */
const logoVer = () => db.settings.logo ? crypto.createHash('md5').update(db.settings.logo).digest('hex').slice(0, 10) : '';
const publicSettings = () => { const { backupDir, logo, ...s } = db.settings; return { ...s, logoUrl: logo ? `/logo?v=${logoVer()}` : null, sellers: db.auth.sellers.map(x => ({ id: x.id, name: x.name })) }; };

/* ================= HTTP ================= */
class HttpErr extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const fail = (code, msg) => { throw new HttpErr(code, msg); };

function readBody(req) {
  return new Promise((res, rej) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { rej(new HttpErr(413, 'Daten zu groß (Foto verkleinern).')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { if (!chunks.length) return res({}); try { res(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { rej(new HttpErr(400, 'Ungültige Daten.')); } });
    req.on('error', rej);
  });
}
function send(res, code, obj) {
  const b = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(b);
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
function serveStatic(req, res, url) {
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Nicht gefunden'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

function cleanProduct(b, old) {
  const s = v => String(v ?? '').trim();
  const p = {
    id: old?.id || newId('p-'), sort: old?.sort ?? (db.products.reduce((a, x) => Math.max(a, x.sort || 0), 0) + 1),
    name: s(b.name), sku: s(b.sku).slice(0, 60), cat: s(b.cat), price: r2(b.price),
    // Einkaufspreis: nicht mitgeschickt (z. B. vom Lager-Konto) → bisherigen behalten
    cost: b.cost === undefined ? (old?.cost ?? null) : (b.cost === null || b.cost === '' ? null : r2(b.cost)), art: ['bed', 'mattress', 'shelf', 'wardrobe', 'sofa', 'table'].includes(b.art) ? b.art : 'shelf',
    desc: s(b.desc), leadOut: s(b.leadOut),
    // neues Foto kommt als data:-URL, ein unverändertes als /img/…-Adresse → bisheriges Foto behalten
    img: typeof b.img === 'string' && b.img.startsWith('data:image/') ? b.img : (typeof b.img === 'string' && b.img.startsWith('/img/') ? old?.img || null : null),
    stockBy: s(b.stockBy),
    colors: (b.colors || []).filter(c => s(c.name)).map(c => {
      const o = { name: s(c.name), hex: /^#[0-9a-f]{3,6}$/i.test(c.hex) ? c.hex : '#9AA19D', price: r2(c.price), stock: Math.max(0, Math.round(+c.stock || 0)) };
      // Größen-Bestand nur übernehmen, wenn weiter nach derselben Eigenschaft getrennt wird
      if (c.sizes && typeof c.sizes === 'object' && s(b.stockBy) === (old?.stockBy || '')) o.sizes = c.sizes;
      return o;
    }),
    options: (b.options || []).map(o => ({ name: s(o.name), values: (o.values || []).filter(v => s(v.label)).map(v => {
      const r = { label: s(v.label), price: r2(v.price) };
      if (s(v.sku)) r.sku = s(v.sku).slice(0, 60);
      const oldV = old?.options.find(x => x.name === s(o.name))?.values.find(x => x.label === r.label);
      const c = v.cost === undefined ? oldV?.cost : (v.cost === null || v.cost === '' ? null : r2(v.cost));
      if (c != null) r.cost = c;
      return r;
    }) })).filter(o => o.name && o.values.length),
    extras: (b.extras || []).filter(e => s(e.label)).map(e => ({ label: s(e.label), price: r2(e.price) }))
  };
  if (!p.name || !p.cat) fail(400, 'Name und Kategorie sind Pflicht.');
  // Farbnamen sind im Lager der Schlüssel – doppelte Namen würden sich gegenseitig überschreiben
  const seen = new Set(); p.colors = p.colors.filter(c => !seen.has(c.name) && seen.add(c.name));
  if (!p.colors.length) p.colors = [{ name: 'Standard', hex: '#9AA19D', price: 0, stock: 0 }];
  return syncStock(p);
}
function addEvent(user, ev) {
  const e = { id: newId('e'), ...ev, at: new Date().toISOString(), by: user.name, byRole: user.role };
  db.events.unshift(e);
  return e;
}

async function api(req, res, url) {
  const m = req.method, p = url.pathname;
  const ip = req.socket.remoteAddress;

  /* ---- ohne Anmeldung ---- */
  if (m === 'GET' && p === '/api/public') return send(res, 200, { firm: db.settings.firm, sellers: db.auth.sellers.map(s => ({ id: s.id, name: s.name })) });
  if (m === 'POST' && p === '/api/login') {
    if (tooMany(ip)) fail(429, 'Zu viele Versuche. Bitte 5 Minuten warten.');
    const b = await readBody(req);
    let u = null, stored = null;
    if (b.role === 'admin') { stored = db.auth.admin; u = { role: 'admin', name: 'Admin' }; }
    else if (b.role === 'lager') { stored = db.auth.lager; u = { role: 'lager', name: 'Lager' }; }
    else if (b.role === 'seller') { const s = db.auth.sellers.find(x => x.id === b.sellerId); if (s) { stored = s.hash; u = { role: 'seller', name: s.name, sellerId: s.id }; } }
    if (!u || !checkPw(b.password || '', stored)) {
      tries.get(ip).push(Date.now());
      fail(401, b.role === 'seller' ? 'PIN stimmt nicht. Bitte erneut eingeben.' : 'Passwort stimmt nicht. Bitte erneut eingeben.');
    }
    tries.delete(ip);
    const token = sign({ ...u, v: stored.slice(-8), exp: Date.now() + TOKEN_DAYS * 864e5 });
    return send(res, 200, { token, session: u });
  }

  /* ---- ab hier angemeldet ---- */
  const auth = req.headers.authorization || '';
  const user = verify(auth.startsWith('Bearer ') ? auth.slice(7) : null);
  if (!user) fail(401, 'Bitte neu anmelden.');
  const need = ok => { if (!ok) fail(403, 'Dafür fehlt die Berechtigung.'); };

  if (m === 'GET' && p === '/api/me') return send(res, 200, { role: user.role, name: user.name, sellerId: user.sellerId });

  if (m === 'GET' && p === '/api/stream') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 3000\n\n');
    const c = { res, cols: colsFor(user.role) };
    clients.add(c);
    req.on('close', () => clients.delete(c));
    return;
  }

  if (m === 'GET' && p === '/api/state') {
    const out = { products: pubProducts(user.role), settings: publicSettings() };
    if (can.sales(user.role)) { out.sales = pubSales(user.role); out.events = db.events; }
    return send(res, 200, out);
  }
  if (m === 'GET' && p === '/api/products') return send(res, 200, pubProducts(user.role));
  if (m === 'GET' && p === '/api/settings') return send(res, 200, publicSettings());
  if (m === 'GET' && p === '/api/sales') { need(can.sales(user.role)); return send(res, 200, pubSales(user.role)); }
  if (m === 'GET' && p === '/api/events') { need(can.sales(user.role)); return send(res, 200, db.events); }

  /* ---- Produkte & Lager ---- */
  let mt;
  if (m === 'POST' && p === '/api/products') {
    need(can.products(user.role));
    const prod = cleanProduct(await readBody(req));
    db.products.push(prod); sortP(db.products);
    persist(() => store.putProduct(prod)); broadcast('products');
    return send(res, 201, pubProduct(prod, user.role));
  }
  if ((mt = p.match(/^\/api\/products\/([^/]+)$/))) {
    need(can.products(user.role));
    const id = decodeURIComponent(mt[1]), i = db.products.findIndex(x => x.id === id);
    if (i < 0) fail(404, 'Produkt nicht gefunden.');
    if (m === 'PUT') {
      const prod = db.products[i] = cleanProduct(await readBody(req), db.products[i]); sortP(db.products);
      persist(() => store.putProduct(prod)); broadcast('products');
      return send(res, 200, pubProduct(prod, user.role));
    }
    if (m === 'DELETE') { db.products.splice(i, 1); persist(() => store.deleteProduct(id)); broadcast('products'); return send(res, 200, { ok: true }); }
  }
  if (m === 'PUT' && (mt = p.match(/^\/api\/products\/([^/]+)\/price$/))) {
    need(can.products(user.role));
    const prod = byId(decodeURIComponent(mt[1])); if (!prod) fail(404, 'Produkt nicht gefunden.');
    const v = +(await readBody(req)).price;
    if (!isFinite(v) || v < 0) fail(400, 'Ungültiger Preis.');
    prod.price = r2(v);
    persist(() => store.putProduct(prod)); broadcast('products');
    return send(res, 200, pubProduct(prod, user.role));
  }
  if (m === 'PUT' && (mt = p.match(/^\/api\/products\/([^/]+)\/stock$/))) {
    need(can.products(user.role));
    const prod = byId(decodeURIComponent(mt[1])); if (!prod) fail(404, 'Produkt nicht gefunden.');
    const b = await readBody(req), c = prod.colors.find(c => c.name === b.color);
    if (!c) fail(404, 'Farbe nicht gefunden.');
    const n = Math.max(0, Math.round(+b.stock || 0));
    if (sizeOpt(prod)) {
      if (!(b.size in (c.sizes || {}))) fail(404, 'Größe nicht gefunden.');
      c.sizes[b.size] = n; syncStock(prod);
    } else c.stock = n;
    persist(() => store.putStock(prod)); broadcast('products');
    return send(res, 200, pubProduct(prod, user.role));
  }

  /* ---- Verkäufe ---- */
  if (m === 'POST' && p === '/api/sales') {
    need(can.sales(user.role));
    const b = await readBody(req), s = calcSale(b.items, b.order || {});
    if (!s.items.length) fail(400, 'Der Warenkorb ist leer.');
    const now = new Date();
    const sale = { id: newId('v'), ...s, date: now.toISOString(), year: now.getFullYear(), month: now.getMonth() + 1,
      sellerId: user.sellerId || 'admin', sellerName: user.name, taken: takeStock(s.items) };
    db.sales.unshift(sale);
    persist(() => { store.putSale(sale); writeOrderRows(sale); flushStock(); }); broadcast('sales', 'products', 'orders');
    return send(res, 201, pubSale(sale, user.role));
  }
  if ((mt = p.match(/^\/api\/sales\/([^/]+)$/))) {
    need(can.sales(user.role));
    const id = decodeURIComponent(mt[1]), i = db.sales.findIndex(x => x.id === id);
    if (i < 0) fail(404, 'Verkauf nicht gefunden (evtl. schon storniert).');
    const old = db.sales[i];
    if (m === 'PUT') {
      const b = await readBody(req), s = calcSale(b.items, b.order || {});
      if (!s.items.length) fail(400, 'Ein Verkauf braucht mindestens einen Artikel. Zum Löschen bitte stornieren.');
      returnStock(old.taken);
      const sale = { ...old, ...s, taken: takeStock(s.items), editedAt: new Date().toISOString(), editedBy: user.name };
      db.sales[i] = sale;
      const fmt = n => new Intl.NumberFormat('de-AT', { style: 'currency', currency: 'EUR' }).format(n);
      // ch = strukturierte Änderungen, damit das Frontend sie in jeder Sprache anzeigen kann
      const parts = [], ch = {};
      if (r2(old.total) !== r2(sale.total)) { ch.total = [r2(old.total), r2(sale.total)]; parts.push(`Gesamt ${fmt(old.total)} → ${fmt(sale.total)}`); }
      const cnt = x => x.items.reduce((a, l) => a + l.qty, 0);
      if (cnt(old) !== cnt(sale) || old.items.length !== sale.items.length) { ch.items = sale.items.map(l => l.qty + '× ' + l.name).join(', '); parts.push(`Artikel: ${ch.items}`); }
      if ((old.customer || '') !== sale.customer) { ch.customer = sale.customer || '—'; parts.push(`Kunde: ${ch.customer}`); }
      if (r2(old.deposit) !== r2(sale.deposit)) { ch.deposit = [r2(old.deposit), r2(sale.deposit)]; parts.push(`Anzahlung ${fmt(old.deposit || 0)} → ${fmt(sale.deposit)}`); }
      const ev = addEvent(user, { saleId: id, type: 'edit', text: parts.join(' · ') || 'Details angepasst', ch });
      persist(() => { store.putSale(sale); store.putEvent(ev); writeOrderRows(sale); flushStock(); }); broadcast('sales', 'events', 'products', 'orders');
      return send(res, 200, pubSale(sale, user.role));
    }
    if (m === 'DELETE') {
      need(can.admin(user.role));
      returnStock(old.taken);
      db.sales.splice(i, 1);
      db.events = db.events.filter(e => e.saleId !== id);
      persist(() => { store.deleteSale(id); store.cancelOrderRows(id, new Date().toISOString(), user.name); flushStock(); }); broadcast('sales', 'events', 'products', 'orders');
      return send(res, 200, { ok: true });
    }
  }
  if (m === 'PUT' && (mt = p.match(/^\/api\/sales\/([^/]+)\/contact$/))) {
    need(can.sales(user.role));
    const sale = db.sales.find(x => x.id === decodeURIComponent(mt[1]));
    if (!sale) fail(404, 'Verkauf nicht gefunden.');
    const b = await readBody(req), s = (v, n) => String(v ?? '').trim().slice(0, n);
    const c = { first: s(b.first, 80), last: s(b.last, 80), street: s(b.street, 150), zip: s(b.zip, 12), city: s(b.city, 80), country: s(b.country, 60), phone: s(b.phone, 40), email: s(b.email, 120) };
    if (!c.first && !c.last) fail(400, 'Bitte Vor- oder Nachname eingeben.');
    const had = !!sale.contact;
    // Kunden liegen in einer eigenen Tabelle; ein Verkauf verweist darauf
    const cid = sale.customerId || newId('k');
    db.sales.forEach(x => { if (x.customerId === cid) x.contact = c; });
    sale.customerId = cid; sale.contact = c; sale.customer = `${c.first} ${c.last}`.trim();
    const ev = addEvent(user, { saleId: sale.id, type: 'contact', text: had ? 'Kundendaten geändert' : 'Kundendaten hinzugefügt' });
    persist(() => { store.putCustomer({ id: cid, ...c }); store.putSale(sale); store.putEvent(ev); writeOrderRows(sale); }); broadcast('sales', 'events', 'orders');
    return send(res, 200, pubSale(sale, user.role));
  }
  /* Archiv: nur Verkäufe, die geliefert/abgeholt UND vollständig bezahlt sind */
  if (m === 'POST' && (mt = p.match(/^\/api\/sales\/([^/]+)\/archive$/))) {
    need(can.sales(user.role));
    const sale = db.sales.find(x => x.id === decodeURIComponent(mt[1]));
    if (!sale) fail(404, 'Verkauf nicht gefunden.');
    const b = await readBody(req), on = b.archived !== false;
    if (on && !saleDone(sale)) fail(400, 'Nur gelieferte und vollständig bezahlte Verkäufe können archiviert werden.');
    sale.archivedAt = on ? new Date().toISOString() : null; sale.archivedBy = on ? user.name : null;
    const ev = addEvent(user, { saleId: sale.id, type: 'archive', text: on ? 'archiviert' : 'aus dem Archiv geholt' });
    persist(() => { store.putSale(sale); store.putEvent(ev); }); broadcast('sales', 'events');
    return send(res, 200, pubSale(sale, user.role));
  }
  if (m === 'POST' && p === '/api/events') {
    need(can.sales(user.role));
    const b = await readBody(req);
    if (!db.sales.some(s => s.id === b.saleId)) fail(404, 'Verkauf nicht gefunden.');
    const note = String(b.note || '').trim().slice(0, 1000);
    let ev;
    if (b.type === 'pay') { const amount = r2(b.amount); if (!amount) fail(400, 'Bitte einen Betrag eingeben.'); ev = { saleId: b.saleId, type: 'pay', amount, method: String(b.method || 'Bar'), note }; if (b.deposit) ev.deposit = true; }
    else if (b.type === 'status') { if (!['Bestellt', 'Lieferbereit', 'Geliefert', 'Abgeholt', 'Reklamation'].includes(b.status)) fail(400, 'Unbekannter Status.'); ev = { saleId: b.saleId, type: 'status', status: b.status, note }; }
    else if (b.type === 'note') { if (!note) fail(400, 'Notiz ist leer.'); ev = { saleId: b.saleId, type: 'note', note }; }
    else fail(400, 'Unbekannter Eintrag.');
    const e = addEvent(user, ev);
    persist(() => store.putEvent(e)); broadcast('events');
    return send(res, 201, e);
  }

  /* ---- Admin: Einstellungen, Benutzer, Sicherung ---- */
  if (m === 'PUT' && p === '/api/settings') {
    need(can.admin(user.role));
    const b = await readBody(req), st = { ...db.settings };
    if ('firm' in b) st.firm = String(b.firm || '').trim().slice(0, 120);
    if ('leadIn' in b) st.leadIn = String(b.leadIn || '').trim() || 'jederzeit lieferbar';
    if ('leadOut' in b) st.leadOut = String(b.leadOut || '').trim() || '6–8 Wochen';
    if ('showStock' in b) st.showStock = !!b.showStock;
    if ('showLead' in b) st.showLead = !!b.showLead;
    if ('orderFirm' in b) st.orderFirm = String(b.orderFirm || '').trim().slice(0, 80);
    for (const k of ['invCompany', 'invPhones', 'invEmail', 'invWeb', 'invIban', 'invBic', 'invPayLabel']) if (k in b) st[k] = String(b[k] || '').trim().slice(0, 200);
    if ('invTerms' in b) st.invTerms = String(b.invTerms || '').trim().slice(0, 2000);
    if ('invPayDays' in b) st.invPayDays = Math.max(0, Math.min(365, Math.round(+b.invPayDays || 0)));
    if ('logo' in b) {
      if (b.logo && !/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(b.logo)) fail(400, 'Logo muss ein Bild sein.');
      st.logo = b.logo || null;
    }
    if ('backupDir' in b) {
      const dir = String(b.backupDir || '').trim();
      if (dir) {
        if (!path.isAbsolute(dir)) fail(400, 'Bitte den vollständigen Pfad angeben, z. B. C:\\Users\\Name\\OneDrive\\Möbel-Backup');
        try { fs.mkdirSync(dir, { recursive: true }); const tf = path.join(dir, '.schreibtest'); fs.writeFileSync(tf, 'ok'); fs.unlinkSync(tf); }
        catch (e) { fail(400, 'Backup-Ordner ist nicht erreichbar oder nicht beschreibbar.'); }
      }
      st.backupDir = dir;
    }
    db.settings = st;
    persist(() => store.putSettings(st)); broadcast('settings');
    if ('backupDir' in b) autoBackup(); // neuer Ordner bekommt gleich die heutige Sicherung
    return send(res, 200, publicSettings());
  }
  if (m === 'GET' && (p === '/api/orders' || p === '/api/orders.xlsx')) {
    need(can.admin(user.role));
    if (p === '/api/orders') return send(res, 200, store.orderRows());
    const buf = orderXlsx();
    res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Length': buf.length, 'Cache-Control': 'no-store',
      'Content-Disposition': `attachment; filename="Bestellliste-${ymd(new Date())}.xlsx"` });
    return res.end(buf);
  }
  if (p === '/api/backup' || p === '/api/backup/download') {
    need(can.admin(user.role));
    if (m === 'GET' && p === '/api/backup') return send(res, 200, backupInfo());
    if (m === 'POST' && p === '/api/backup') { const r = makeBackup('manuell'); if (!r.file) fail(500, 'Sicherung fehlgeschlagen: ' + r.error); return send(res, 200, backupInfo()); }
    if (m === 'GET' && p === '/api/backup/download') {
      const tmp = path.join(os.tmpdir(), `moebel-download-${Date.now()}.sqlite`);
      store.backupTo(tmp);
      res.writeHead(200, { 'Content-Type': 'application/vnd.sqlite3', 'Content-Length': fs.statSync(tmp).size, 'Cache-Control': 'no-store',
        'Content-Disposition': `attachment; filename="moebel-${ymd(new Date())}.sqlite"` });
      const rs = fs.createReadStream(tmp);
      const clean = () => fs.unlink(tmp, () => {});
      rs.on('close', clean); rs.on('error', clean);
      return rs.pipe(res);
    }
  }
  if (m === 'POST' && p === '/api/sellers') {
    need(can.admin(user.role));
    const b = await readBody(req), name = String(b.name || '').trim(), pin = String(b.pin || '').trim();
    if (!name || pin.length < 4) fail(400, 'Name und mindestens 4-stellige PIN eingeben.');
    const s = { id: newId('s'), name, hash: hashPw(pin), createdAt: new Date().toISOString() };
    db.auth.sellers.push(s);
    persist(() => store.putUser({ ...s, role: 'seller' })); broadcast('settings');
    return send(res, 201, publicSettings());
  }
  if ((mt = p.match(/^\/api\/sellers\/([^/]+)(\/pin)?$/))) {
    need(can.admin(user.role));
    const s = db.auth.sellers.find(x => x.id === decodeURIComponent(mt[1]));
    if (!s) fail(404, 'Verkäufer nicht gefunden.');
    if (m === 'PUT' && mt[2]) {
      const pin = String((await readBody(req)).pin || '').trim();
      if (pin.length < 4) fail(400, 'Mindestens 4 Ziffern.');
      s.hash = hashPw(pin);
      persist(() => store.putUser({ ...s, role: 'seller' }));
      return send(res, 200, { ok: true });
    }
    if (m === 'DELETE' && !mt[2]) {
      db.auth.sellers = db.auth.sellers.filter(x => x !== s);
      persist(() => store.deleteUser(s.id)); broadcast('settings');
      return send(res, 200, publicSettings());
    }
  }
  if (m === 'PUT' && p === '/api/passwords') {
    need(can.admin(user.role));
    const b = await readBody(req);
    if (!['admin', 'lager'].includes(b.who)) fail(400, 'Unbekannter Zugang.');
    if (String(b.password || '').length < 4) fail(400, 'Mindestens 4 Zeichen.');
    db.auth[b.who] = hashPw(b.password);
    persist(() => store.putUser({ id: b.who, role: b.who, name: b.who === 'admin' ? 'Admin' : 'Lager', hash: db.auth[b.who] }));
    const out = { ok: true };
    if (b.who === 'admin') out.token = sign({ role: 'admin', name: 'Admin', v: db.auth.admin.slice(-8), exp: Date.now() + TOKEN_DAYS * 864e5 });
    return send(res, 200, out);
  }

  fail(404, 'Unbekannte Anfrage.');
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/logo' && req.method === 'GET') {
      const d = /^data:([^;,]+);base64,(.*)$/s.exec(db.settings.logo || '');
      if (!d) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': d[1], 'Cache-Control': 'public, max-age=31536000, immutable' });
      return res.end(Buffer.from(d[2], 'base64'));
    }
    const im = url.pathname.match(/^\/img\/([^/]+)$/);
    if (im && req.method === 'GET') {
      // Produktfotos (öffentlich, lange zwischenspeicherbar – die Adresse ändert sich mit jedem neuen Foto)
      const prod = byId(decodeURIComponent(im[1])), d = prod && /^data:([^;,]+);base64,(.*)$/s.exec(prod.img || '');
      if (!d) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': d[1], 'Cache-Control': 'public, max-age=31536000, immutable' });
      return res.end(Buffer.from(d[2], 'base64'));
    }
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else if (req.method === 'GET' || req.method === 'HEAD') serveStatic(req, res, url);
    else { res.writeHead(405); res.end(); }
  } catch (e) {
    if (!(e instanceof HttpErr)) console.error(e);
    if (!res.headersSent) send(res, e.code && e.code >= 400 && e.code < 600 ? e.code : 500, { error: e instanceof HttpErr ? e.message : 'Serverfehler.' });
  }
});
server.listen(PORT, HOST, () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\n  FIRMA Verkaufsberater läuft.');
  console.log(`  Auf diesem PC:      http://localhost:${PORT}`);
  ips.forEach(ip => console.log(`  Im WLAN (iPad):     http://${ip}:${PORT}`));
  console.log(`  Datenbank:          ${DB_FILE}`);
  console.log(`  Sicherungen:        ${backupDir()}`);
  if (importedJson) console.log(`\n  Bisherige Daten aus db.json in die Datenbank übernommen (alte Datei: db.json.uebernommen).`);
  if (firstRun) {
    console.log('\n  Erster Start – Zugangsdaten (bitte als Admin unter „Benutzer“ ändern):');
    console.log(`    Admin: ${DEFAULT_PW.admin}   Lager: ${DEFAULT_PW.lager}   ` + Object.entries(DEFAULT_PW.sellers).map(([n, p]) => `${n}: ${p}`).join('   '));
  }
  console.log('\n  Beenden mit Strg+C.\n');
  // ältere Verkäufe ohne Zeilen in der Bestellliste nachtragen
  const missing = db.sales.filter(s => !store.hasOrderRows(s.id));
  if (missing.length) { store.tx(() => missing.forEach(writeOrderRows)); console.log(`  Bestellliste: ${missing.length} Verkäufe nachgetragen.`); }
  autoBackup();
  setInterval(autoBackup, 60 * 60 * 1000); // stündlich prüfen, ob die heutige Sicherung schon da ist
});
// sauber beenden, damit die Datenbank-Datei vollständig geschrieben ist
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { try { store.close(); } catch (e) {} process.exit(0); });
