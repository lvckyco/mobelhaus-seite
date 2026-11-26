/* FIRMA Verkaufsberater – Datenbank (SQLite, in Node.js eingebaut)
 * Alle Daten liegen in data/moebel.sqlite: Produkte, Fotos, Lager, Kunden, Verkäufe, Zahlungen, Verlauf, Benutzer, Einstellungen.
 * Der Server hält zusätzlich eine Kopie im Arbeitsspeicher (schnelles Lesen); jede Änderung wird sofort
 * in einer Transaktion in die Datenbank geschrieben.
 */
'use strict';
const fs = require('fs');
const path = require('path');

// node:sqlite meldet beim Laden eine „ExperimentalWarning“ – für den Betrieb ohne Bedeutung, daher ausblenden
const emitWarning = process.emitWarning;
process.emitWarning = (w, ...a) => {
  const type = typeof a[0] === 'string' ? a[0] : a[0]?.type;
  if (type === 'ExperimentalWarning' && /SQLite/i.test(String(w))) return;
  return emitWarning.call(process, w, ...a);
};
const { DatabaseSync } = require('node:sqlite');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, role TEXT NOT NULL CHECK (role IN ('admin','lager','seller')),
  name TEXT NOT NULL, pw_hash TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY, sort INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL, category TEXT NOT NULL,
  base_price REAL NOT NULL DEFAULT 0, art TEXT NOT NULL DEFAULT 'shelf', description TEXT NOT NULL DEFAULT '',
  lead_time TEXT NOT NULL DEFAULT '', stock_by TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS product_images (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE, mime TEXT NOT NULL, data BLOB NOT NULL);
CREATE TABLE IF NOT EXISTS product_colors (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE, pos INTEGER NOT NULL,
  name TEXT NOT NULL, hex TEXT NOT NULL, surcharge REAL NOT NULL DEFAULT 0, PRIMARY KEY (product_id, pos));
CREATE TABLE IF NOT EXISTS product_options (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE, pos INTEGER NOT NULL, name TEXT NOT NULL,
  PRIMARY KEY (product_id, pos));
CREATE TABLE IF NOT EXISTS product_option_values (
  product_id TEXT NOT NULL, option_pos INTEGER NOT NULL, pos INTEGER NOT NULL, label TEXT NOT NULL, surcharge REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id, option_pos, pos),
  FOREIGN KEY (product_id, option_pos) REFERENCES product_options(product_id, pos) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS product_extras (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE, pos INTEGER NOT NULL, label TEXT NOT NULL,
  price REAL NOT NULL DEFAULT 0, PRIMARY KEY (product_id, pos));
-- Lagerstand je Produkt, Farbe und Größe (size = '' wenn nicht nach Größe getrennt)
CREATE TABLE IF NOT EXISTS stock (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE, color TEXT NOT NULL, size TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0), PRIMARY KEY (product_id, color, size));
CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY, first_name TEXT NOT NULL DEFAULT '', last_name TEXT NOT NULL DEFAULT '', street TEXT NOT NULL DEFAULT '',
  zip TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sales (
  id TEXT PRIMARY KEY, date TEXT NOT NULL, year INTEGER NOT NULL, month INTEGER NOT NULL,
  seller_id TEXT NOT NULL, seller_name TEXT NOT NULL, customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  customer_text TEXT NOT NULL DEFAULT '', payment TEXT NOT NULL DEFAULT 'Bar',
  disc_type TEXT NOT NULL DEFAULT '%', disc_val REAL NOT NULL DEFAULT 0, delivery REAL NOT NULL DEFAULT 0,
  dep_type TEXT NOT NULL DEFAULT '€', dep_val REAL NOT NULL DEFAULT 0,
  list_total REAL NOT NULL, subtotal REAL NOT NULL, line_discount REAL NOT NULL, order_discount REAL NOT NULL,
  discount REAL NOT NULL, total REAL NOT NULL, vat REAL NOT NULL, deposit REAL NOT NULL, rest REAL NOT NULL,
  disc_label TEXT NOT NULL DEFAULT '', edited_at TEXT, edited_by TEXT);
CREATE INDEX IF NOT EXISTS sales_date ON sales(date);
CREATE TABLE IF NOT EXISTS sale_items (
  sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE, pos INTEGER NOT NULL,
  product_id TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, size TEXT NOT NULL DEFAULT '',
  options_json TEXT NOT NULL DEFAULT '[]', extras_json TEXT NOT NULL DEFAULT '[]',
  unit_price REAL NOT NULL, qty INTEGER NOT NULL, discount_pct REAL NOT NULL DEFAULT 0,
  list_amount REAL NOT NULL, net_amount REAL NOT NULL, lead_time TEXT NOT NULL DEFAULT '', avail TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (sale_id, pos));
-- welche Lagerware ein Verkauf abgebucht hat (für Storno / Änderung)
CREATE TABLE IF NOT EXISTS sale_stock_taken (
  sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE, product_id TEXT NOT NULL, color TEXT NOT NULL,
  size TEXT NOT NULL DEFAULT '', qty INTEGER NOT NULL);
-- Verlauf: Zahlungen, Status, Notizen, Änderungen
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY, sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE, type TEXT NOT NULL, at TEXT NOT NULL,
  by_name TEXT NOT NULL DEFAULT '', by_role TEXT NOT NULL DEFAULT '', amount REAL, method TEXT, status TEXT,
  note TEXT NOT NULL DEFAULT '', text TEXT NOT NULL DEFAULT '', changes_json TEXT);
CREATE INDEX IF NOT EXISTS events_sale ON events(sale_id, at);
-- Bestellliste (für die Excel-Datei an den Lieferanten): eine Zeile je Verkaufsposition.
-- Bleibt bei Storno erhalten und wird nur als storniert markiert (kein Fremdschlüssel auf sales).
CREATE TABLE IF NOT EXISTS order_rows (
  id TEXT PRIMARY KEY, sale_id TEXT NOT NULL, pos INTEGER NOT NULL, firm TEXT NOT NULL DEFAULT '', seller TEXT NOT NULL DEFAULT '',
  product TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '', color TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL DEFAULT 1, city TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', customer TEXT NOT NULL DEFAULT '',
  order_date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', sku TEXT NOT NULL DEFAULT '', cancelled_at TEXT, cancelled_by TEXT);
CREATE INDEX IF NOT EXISTS order_rows_sale ON order_rows(sale_id);
`;

function open(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fresh = !fs.existsSync(file);
  const d = new DatabaseSync(file);
  d.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;');
  d.exec(SCHEMA);
  // Version 2: Artikelnummern (Produkt, Größen-/Ausführungswert, Verkaufsposition)
  for (const t of ['products', 'product_option_values', 'sale_items']) {
    if (!d.prepare(`PRAGMA table_info(${t})`).all().some(c => c.name === 'sku')) d.exec(`ALTER TABLE ${t} ADD COLUMN sku TEXT NOT NULL DEFAULT ''`);
  }
  // Version 3: Einkaufspreise (nur für Admin sichtbar) – leer = unbekannt
  for (const t of ['products', 'product_option_values', 'sale_items']) {
    if (!d.prepare(`PRAGMA table_info(${t})`).all().some(c => c.name === 'cost')) d.exec(`ALTER TABLE ${t} ADD COLUMN cost REAL`);
  }
  // Version 4: Notiz je Verkaufsposition, Land beim Kunden
  if (!d.prepare('PRAGMA table_info(sale_items)').all().some(c => c.name === 'note')) d.exec("ALTER TABLE sale_items ADD COLUMN note TEXT NOT NULL DEFAULT ''");
  if (!d.prepare('PRAGMA table_info(customers)').all().some(c => c.name === 'country')) d.exec("ALTER TABLE customers ADD COLUMN country TEXT NOT NULL DEFAULT ''");
  // Version 5: Archiv (erledigte Verkäufe: geliefert + bezahlt)
  if (!d.prepare('PRAGMA table_info(sales)').all().some(c => c.name === 'archived_at')) d.exec('ALTER TABLE sales ADD COLUMN archived_at TEXT; ALTER TABLE sales ADD COLUMN archived_by TEXT;');
  // Version 6: Zahlung als Anzahlung markierbar
  if (!d.prepare('PRAGMA table_info(events)').all().some(c => c.name === 'is_deposit')) d.exec('ALTER TABLE events ADD COLUMN is_deposit INTEGER NOT NULL DEFAULT 0');
  d.exec('PRAGMA user_version = 6');

  const st = {}; // vorbereitete Abfragen
  const q = sql => st[sql] || (st[sql] = d.prepare(sql));
  const run = (sql, ...a) => q(sql).run(...a.map(v => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
  const all = (sql, ...a) => q(sql).all(...a);
  const get = (sql, ...a) => q(sql).get(...a);
  let depth = 0;
  function tx(fn) {
    if (depth) return fn(); // verschachtelt: läuft in der äußeren Transaktion mit
    depth++; d.exec('BEGIN IMMEDIATE');
    try { const r = fn(); d.exec('COMMIT'); return r; }
    catch (e) { try { d.exec('ROLLBACK'); } catch (_) {} throw e; }
    finally { depth--; }
  }

  /* ---------- Hilfen Bild ---------- */
  const imgToRow = url => { const m = /^data:([^;,]+);base64,(.*)$/s.exec(url || ''); return m ? { mime: m[1], data: Buffer.from(m[2], 'base64') } : null; };
  const rowToImg = r => r ? `data:${r.mime};base64,${Buffer.from(r.data).toString('base64')}` : null;
  const J = s => { try { return JSON.parse(s); } catch (e) { return null; } };

  /* ---------- Schreiben ---------- */
  const store = {
    file, fresh, tx,
    isEmpty: () => !get('SELECT 1 AS x FROM users LIMIT 1'),
    getMeta: k => get('SELECT value FROM meta WHERE key = ?', k)?.value ?? null,
    setMeta: (k, v) => run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, String(v)),
    putSettings(s) { tx(() => { for (const k in s) run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, JSON.stringify(s[k])); }); },
    putUser(u) {
      run(`INSERT INTO users (id, role, name, pw_hash, created_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET name = excluded.name, pw_hash = excluded.pw_hash`, u.id, u.role, u.name, u.hash, u.createdAt || new Date().toISOString());
    },
    deleteUser: id => run('DELETE FROM users WHERE id = ?', id),
    putProduct(p) {
      tx(() => {
        run('DELETE FROM products WHERE id = ?', p.id); // löscht Farben, Optionen, Extras, Lager, Foto mit (CASCADE)
        run('INSERT INTO products (id, sort, name, category, base_price, art, description, lead_time, stock_by, sku, cost) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
          p.id, p.sort || 0, p.name, p.cat, p.price || 0, p.art || 'shelf', p.desc || '', p.leadOut || '', p.stockBy || '', p.sku || '', p.cost ?? null);
        const img = imgToRow(p.img);
        if (img) run('INSERT INTO product_images (product_id, mime, data) VALUES (?, ?, ?)', p.id, img.mime, img.data);
        p.colors.forEach((c, i) => run('INSERT INTO product_colors (product_id, pos, name, hex, surcharge) VALUES (?,?,?,?,?)', p.id, i, c.name, c.hex, c.price || 0));
        p.options.forEach((o, i) => {
          run('INSERT INTO product_options (product_id, pos, name) VALUES (?,?,?)', p.id, i, o.name);
          o.values.forEach((v, j) => run('INSERT INTO product_option_values (product_id, option_pos, pos, label, surcharge, sku, cost) VALUES (?,?,?,?,?,?,?)', p.id, i, j, v.label, v.price || 0, v.sku || '', v.cost ?? null));
        });
        p.extras.forEach((e, i) => run('INSERT INTO product_extras (product_id, pos, label, price) VALUES (?,?,?,?)', p.id, i, e.label, e.price || 0));
        store.putStock(p);
      });
    },
    putStock(p) {
      tx(() => {
        run('DELETE FROM stock WHERE product_id = ?', p.id);
        for (const c of p.colors) {
          if (c.sizes) for (const s in c.sizes) run('INSERT INTO stock (product_id, color, size, qty) VALUES (?,?,?,?)', p.id, c.name, s, c.sizes[s] || 0);
          else run('INSERT INTO stock (product_id, color, size, qty) VALUES (?,?,?,?)', p.id, c.name, '', c.stock || 0);
        }
      });
    },
    deleteProduct: id => run('DELETE FROM products WHERE id = ?', id),
    putCustomer(c) {
      const now = new Date().toISOString();
      run(`INSERT INTO customers (id, first_name, last_name, street, zip, city, phone, email, created_at, updated_at, country) VALUES (?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO UPDATE SET first_name = excluded.first_name, last_name = excluded.last_name, street = excluded.street, zip = excluded.zip,
           city = excluded.city, phone = excluded.phone, email = excluded.email, updated_at = excluded.updated_at, country = excluded.country`,
        c.id, c.first || '', c.last || '', c.street || '', c.zip || '', c.city || '', c.phone || '', c.email || '', c.createdAt || now, now, c.country || '');
    },
    /* Bestellliste: offene (nicht stornierte) Zeilen eines Verkaufs ersetzen */
    putOrderRows(saleId, rows) {
      tx(() => {
        run('DELETE FROM order_rows WHERE sale_id = ? AND cancelled_at IS NULL', saleId);
        rows.forEach((r, i) => run(`INSERT INTO order_rows (id, sale_id, pos, firm, seller, product, model, color, category, qty, city, country, customer, order_date, note, sku)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, r.id || `${saleId}-${i}-${Date.now().toString(36)}`, saleId, i, r.firm, r.seller, r.product, r.model, r.color, r.category,
          r.qty, r.city, r.country, r.customer, r.date, r.note, r.sku));
      });
    },
    cancelOrderRows: (saleId, at, by) => run('UPDATE order_rows SET cancelled_at = ?, cancelled_by = ? WHERE sale_id = ? AND cancelled_at IS NULL', at, by, saleId),
    hasOrderRows: saleId => !!get('SELECT 1 AS x FROM order_rows WHERE sale_id = ? LIMIT 1', saleId),
    orderRows: () => all('SELECT * FROM order_rows ORDER BY order_date DESC, sale_id, pos').map(r => ({
      id: r.id, saleId: r.sale_id, pos: r.pos, firm: r.firm, seller: r.seller, product: r.product, model: r.model, color: r.color, category: r.category,
      qty: r.qty, city: r.city, country: r.country, customer: r.customer, date: r.order_date, note: r.note, sku: r.sku, cancelledAt: r.cancelled_at, cancelledBy: r.cancelled_by
    })),
    putSale(s) {
      tx(() => {
        const o = s.order || {};
        run(`INSERT INTO sales (id, date, year, month, seller_id, seller_name, customer_id, customer_text, payment, disc_type, disc_val, delivery,
               dep_type, dep_val, list_total, subtotal, line_discount, order_discount, discount, total, vat, deposit, rest, disc_label, edited_at, edited_by,
               archived_at, archived_by)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
             ON CONFLICT(id) DO UPDATE SET customer_id = excluded.customer_id, customer_text = excluded.customer_text, payment = excluded.payment,
               disc_type = excluded.disc_type, disc_val = excluded.disc_val, delivery = excluded.delivery, dep_type = excluded.dep_type, dep_val = excluded.dep_val,
               list_total = excluded.list_total, subtotal = excluded.subtotal, line_discount = excluded.line_discount, order_discount = excluded.order_discount,
               discount = excluded.discount, total = excluded.total, vat = excluded.vat, deposit = excluded.deposit, rest = excluded.rest,
               disc_label = excluded.disc_label, edited_at = excluded.edited_at, edited_by = excluded.edited_by,
               archived_at = excluded.archived_at, archived_by = excluded.archived_by`,
          s.id, s.date, s.year, s.month, s.sellerId, s.sellerName, s.customerId || null, s.customer || '', s.payment || 'Bar',
          o.discType || '%', o.discVal || 0, s.delivery || 0, o.depType || '€', o.depVal || 0,
          s.list || 0, s.sub || 0, s.lineDisc || 0, s.orderDisc || 0, s.discount || 0, s.total || 0, s.vat || 0, s.deposit || 0, s.rest || 0,
          s.discLabel || '', s.editedAt || null, s.editedBy || null, s.archivedAt || null, s.archivedBy || null);
        run('DELETE FROM sale_items WHERE sale_id = ?', s.id);
        s.items.forEach((l, i) => run(`INSERT INTO sale_items (sale_id, pos, product_id, name, color, size, options_json, extras_json, unit_price, qty,
            discount_pct, list_amount, net_amount, lead_time, avail, sku, cost, note) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          s.id, i, l.pid || '', l.name || '', l.color || '', l.size || '', JSON.stringify(l.opts || []), JSON.stringify(l.extras || []),
          l.unit || 0, l.qty || 1, l.disc || 0, l.list || 0, l.net || 0, l.lead || '', l.availCls || '', l.sku || '', l.cost ?? null, l.note || ''));
        run('DELETE FROM sale_stock_taken WHERE sale_id = ?', s.id);
        (s.taken || []).forEach(t => run('INSERT INTO sale_stock_taken (sale_id, product_id, color, size, qty) VALUES (?,?,?,?,?)', s.id, t.pid, t.color, t.size || '', t.qty));
      });
    },
    deleteSale: id => run('DELETE FROM sales WHERE id = ?', id), // Positionen, Abbuchungen und Verlauf werden mitgelöscht
    putEvent(e) {
      run(`INSERT INTO events (id, sale_id, type, at, by_name, by_role, amount, method, status, note, text, changes_json, is_deposit) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
           ON CONFLICT(id) DO NOTHING`,
        e.id, e.saleId, e.type, e.at, e.by || '', e.byRole || '', e.amount ?? null, e.method ?? null, e.status ?? null, e.note || '', e.text || '',
        e.ch ? JSON.stringify(e.ch) : null, e.deposit ? 1 : 0);
    },

    /* ---------- Alles laden (gleiche Form wie die API sie ausliefert) ---------- */
    loadAll() {
      const settings = {};
      for (const r of all('SELECT key, value FROM settings')) settings[r.key] = J(r.value);
      const users = all('SELECT * FROM users ORDER BY created_at, rowid');
      const auth = {
        admin: users.find(u => u.role === 'admin')?.pw_hash, lager: users.find(u => u.role === 'lager')?.pw_hash,
        sellers: users.filter(u => u.role === 'seller').map(u => ({ id: u.id, name: u.name, hash: u.pw_hash, createdAt: u.created_at }))
      };
      const group = (rows, k) => { const m = new Map(); for (const r of rows) { if (!m.has(r[k])) m.set(r[k], []); m.get(r[k]).push(r); } return m; };
      const colors = group(all('SELECT * FROM product_colors ORDER BY product_id, pos'), 'product_id');
      const opts = group(all('SELECT * FROM product_options ORDER BY product_id, pos'), 'product_id');
      const vals = group(all('SELECT * FROM product_option_values ORDER BY product_id, option_pos, pos'), 'product_id');
      const extras = group(all('SELECT * FROM product_extras ORDER BY product_id, pos'), 'product_id');
      const stock = group(all('SELECT * FROM stock'), 'product_id');
      const imgs = new Map(all('SELECT * FROM product_images').map(r => [r.product_id, rowToImg(r)]));
      const products = all('SELECT * FROM products ORDER BY sort, name').map(r => {
        const options = (opts.get(r.id) || []).map(o => ({ name: o.name, values: (vals.get(r.id) || []).filter(v => v.option_pos === o.pos).map(v => { const o = { label: v.label, price: v.surcharge }; if (v.sku) o.sku = v.sku; if (v.cost != null) o.cost = v.cost; return o; }) }));
        const so = r.stock_by ? options.find(o => o.name === r.stock_by) : null;
        const sRows = stock.get(r.id) || [];
        return {
          id: r.id, sort: r.sort, name: r.name, sku: r.sku || '', cost: r.cost ?? null, cat: r.category, art: r.art, price: r.base_price, desc: r.description, leadOut: r.lead_time,
          img: imgs.get(r.id) || null, stockBy: so ? r.stock_by : '',
          colors: (colors.get(r.id) || []).map(c => {
            const mine = sRows.filter(x => x.color === c.name);
            const col = { name: c.name, hex: c.hex, price: c.surcharge };
            if (so) { col.sizes = {}; so.values.forEach(v => { col.sizes[v.label] = mine.find(x => x.size === v.label)?.qty || 0; }); col.stock = Object.values(col.sizes).reduce((a, b) => a + b, 0); }
            else col.stock = mine.find(x => x.size === '')?.qty || 0;
            return col;
          }),
          options, extras: (extras.get(r.id) || []).map(e => ({ label: e.label, price: e.price }))
        };
      });
      const customers = new Map(all('SELECT * FROM customers').map(c => [c.id, { first: c.first_name, last: c.last_name, street: c.street, zip: c.zip, city: c.city, country: c.country || '', phone: c.phone, email: c.email, createdAt: c.created_at }]));
      const items = group(all('SELECT * FROM sale_items ORDER BY sale_id, pos'), 'sale_id');
      const taken = group(all('SELECT * FROM sale_stock_taken'), 'sale_id');
      const sales = all('SELECT * FROM sales ORDER BY date DESC, rowid DESC').map(r => {
        const s = {
          id: r.id, date: r.date, year: r.year, month: r.month, sellerId: r.seller_id, sellerName: r.seller_name,
          customer: r.customer_text, payment: r.payment, list: r.list_total, sub: r.subtotal, lineDisc: r.line_discount, orderDisc: r.order_discount,
          discount: r.discount, delivery: r.delivery, total: r.total, vat: r.vat, deposit: r.deposit, rest: r.rest, discLabel: r.disc_label,
          order: { customer: r.customer_text, discType: r.disc_type, discVal: r.disc_val, delivery: r.delivery, depType: r.dep_type, depVal: r.dep_val, payment: r.payment },
          items: (items.get(r.id) || []).map(l => ({
            pid: l.product_id, name: l.name, sku: l.sku || '', color: l.color, size: l.size, opts: J(l.options_json) || [], extras: J(l.extras_json) || [],
            unit: l.unit_price, cost: l.cost ?? null, note: l.note || '', qty: l.qty, disc: l.discount_pct, list: l.list_amount, net: l.net_amount, lead: l.lead_time, availCls: l.avail
          })),
          taken: (taken.get(r.id) || []).map(t => ({ pid: t.product_id, color: t.color, size: t.size, qty: t.qty }))
        };
        if (r.customer_id && customers.has(r.customer_id)) { s.customerId = r.customer_id; const { createdAt, ...c } = customers.get(r.customer_id); s.contact = c; }
        if (r.edited_at) { s.editedAt = r.edited_at; s.editedBy = r.edited_by; }
        if (r.archived_at) { s.archivedAt = r.archived_at; s.archivedBy = r.archived_by; }
        return s;
      });
      const events = all('SELECT * FROM events ORDER BY at DESC, rowid DESC').map(r => {
        const e = { id: r.id, saleId: r.sale_id, type: r.type, at: r.at, by: r.by_name, byRole: r.by_role, note: r.note };
        if (r.amount != null) e.amount = r.amount;
        if (r.method != null) e.method = r.method;
        if (r.status != null) e.status = r.status;
        if (r.text) e.text = r.text;
        if (r.changes_json) e.ch = J(r.changes_json);
        if (r.is_deposit) e.deposit = true;
        return e;
      });
      return { settings, auth, products, sales, events };
    },

    /* ---------- Übernahme eines kompletten Datenbestands (Erststart / Umzug von db.json) ---------- */
    importAll(obj, newId) {
      tx(() => {
        store.putSettings(obj.settings || {});
        store.putUser({ id: 'admin', role: 'admin', name: 'Admin', hash: obj.auth.admin });
        store.putUser({ id: 'lager', role: 'lager', name: 'Lager', hash: obj.auth.lager });
        (obj.auth.sellers || []).forEach((s, i) => store.putUser({ id: s.id, role: 'seller', name: s.name, hash: s.hash, createdAt: new Date(Date.now() + i).toISOString() }));
        (obj.products || []).forEach(p => store.putProduct(p));
        const ids = new Set();
        (obj.sales || []).forEach(s => {
          if (s.contact && !s.customerId) { s.customerId = newId('k'); store.putCustomer({ id: s.customerId, ...s.contact }); }
          store.putSale(s); ids.add(s.id);
        });
        (obj.events || []).filter(e => ids.has(e.saleId)).forEach(e => store.putEvent(e));
      });
    },

    /* ---------- Sicherung ---------- */
    // VACUUM INTO erzeugt eine vollständige, in sich stimmige Kopie – auch während der Server läuft
    backupTo(target) { fs.mkdirSync(path.dirname(target), { recursive: true }); run('VACUUM INTO ?', target); return target; },
    size: () => { try { return fs.statSync(file).size + (fs.existsSync(file + '-wal') ? fs.statSync(file + '-wal').size : 0); } catch (e) { return 0; } },
    close: () => d.close()
  };
  return store;
}

module.exports = { open };
