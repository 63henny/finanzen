// Speicherung in IndexedDB. Jede Funktion ist erst fertig, wenn die Daten wirklich geschrieben sind.
const NAME = 'meine-finanzen';
let opening = null;

const open = () => {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('expenses', { keyPath: 'id' });
      req.result.createObjectStore('kv');
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  }).catch((err) => { opening = null; throw err; });
  return opening;
};

const run = async (mode, work) => {
  const attempt = async () => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['expenses', 'kv'], mode, { durability: 'strict' });
      const result = work(tx.objectStore('expenses'), tx.objectStore('kv'));
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Speichern abgebrochen'));
    });
  };
  try {
    return await attempt();
  } catch (err) {
    // iOS trennt die Verbindung manchmal, während die App im Hintergrund ist: einmal neu verbinden.
    if (!['InvalidStateError', 'UnknownError', 'AbortError'].includes(err?.name)) throw err;
    opening = null;
    return attempt();
  }
};

export const load = async () => {
  const r = await run('readonly', (expenses, kv) => ({
    expenses: expenses.getAll(), settings: kv.get('settings'), meta: kv.get('meta'),
  }));
  return { expenses: r.expenses.result, settings: r.settings.result, meta: r.meta.result || {} };
};
export const putExpense = (expense, meta) =>
  run('readwrite', (expenses, kv) => { expenses.put(expense); kv.put(meta, 'meta'); });
export const deleteExpense = (id) => run('readwrite', (expenses) => { expenses.delete(id); });
export const putSettings = (settings) => run('readwrite', (_, kv) => { kv.put(settings, 'settings'); });
export const putMeta = (meta) => run('readwrite', (_, kv) => { kv.put(meta, 'meta'); });
// Alles in einer Transaktion: klappt ganz oder gar nicht, nie halb.
export const replaceAll = (settings, list, meta) =>
  run('readwrite', (expenses, kv) => {
    expenses.clear();
    for (const e of list) expenses.put(e);
    kv.put(settings, 'settings');
    kv.put(meta, 'meta');
  });
