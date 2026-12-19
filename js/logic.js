// Reine Rechenlogik: kein DOM, keine Speicherung. Alle Beträge in Cent (Integer).
// Monate als 'YYYY-MM', Tage als 'YYYY-MM-DD', immer lokal (nie UTC).

// ---------- Datum ----------
const pad = (n) => String(n).padStart(2, '0');
export const toDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toDay(new Date());
export const monthOf = (day) => day.slice(0, 7);
const monthIndex = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
export const addMonths = (m, n) => {
  const i = monthIndex(m) + n;
  return `${String(Math.floor(i / 12)).padStart(4, '0')}-${pad((i % 12) + 1)}`;
};
// Mittags rechnen, damit die Zeitumstellung keinen Tag verschiebt.
const parseDay = (day) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const addDays = (day, n) => {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return toDay(d);
};
// Woche läuft Montag bis Sonntag.
export const weekOf = (day) => {
  const monday = addDays(day, -((parseDay(day).getDay() + 6) % 7));
  return { from: monday, to: addDays(monday, 6) };
};
export const isMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const isDay = (s) =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toDay(parseDay(s)) === s;

const fmtMonthName = new Intl.DateTimeFormat('de-DE', { month: 'long' });
export const monthName = (m) => fmtMonthName.format(parseDay(`${m}-01`));
export const monthLabel = (m) => `${monthName(m)} ${m.slice(0, 4)}`;
const fmtShortDay = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const fmtWeekday = new Intl.DateTimeFormat('de-DE', { weekday: 'short' });
export const dayLabel = (day) => fmtShortDay.format(parseDay(day));
export const weekdayLabel = (day) => fmtWeekday.format(parseDay(day));

// ---------- Beträge ----------
const fmt2 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const fmt0 = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const minus = (s) => s.replace('-', '\u2212');
export const euro = (c) => minus(fmt2.format(c / 100));
// Ohne ,00 bei glatten Beträgen (für „+150 € pro Monat“).
export const euroShort = (c) => minus((c % 100 === 0 ? fmt0 : fmt2).format(c / 100));
// Für Eingabefelder: 1234,5 → "1234,50", 150 → "150"
export const toInput = (c) => {
  if (c == null) return '';
  const abs = Math.abs(c);
  const rest = abs % 100;
  return (c < 0 ? '-' : '') + Math.floor(abs / 100) + (rest ? ',' + pad(rest) : '');
};

export const MAX_CENT = 1_000_000_000; // 10 Mio. €

// Liest "12,50", "12.50", "1.234,56", "1.234" (= 1234 €). Liefert Cent oder null.
export const parseAmount = (text) => {
  let s = String(text).replace(/[\s\u00a0€]/g, '').replace('\u2212', '-');
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  let decimal = '';
  if (comma >= 0 && dot >= 0) decimal = comma > dot ? ',' : '.';
  else if (comma >= 0) decimal = ',';
  else if (dot >= 0 && !/^\d{1,3}(\.\d{3})+$/.test(s)) decimal = '.';
  let whole = s;
  let frac = '';
  if (decimal) {
    const parts = s.split(decimal);
    if (parts.length !== 2) return null;
    [whole, frac] = parts;
    if (!/^\d{0,2}$/.test(frac)) return null;
  }
  if (/[.,]/.test(whole) && !/^\d{1,3}([.,]\d{3})+$/.test(whole)) return null;
  whole = whole.replace(/[.,]/g, '');
  const cents = Number(whole || 0) * 100 + Number(frac.padEnd(2, '0') || 0);
  if (!Number.isSafeInteger(cents) || cents > MAX_CENT) return null;
  return neg ? -cents : cents;
};

// ---------- Monatsbeträge mit Verlauf ----------
// `rates` merkt sich frühere Beträge: [{ until: '2027-05', monthly: 10000 }], aufsteigend.
// So ändert eine Erhöhung ab Juni nicht nachträglich die Gutschriften davor.
export const rateAt = (monthly, rates, month) => {
  const old = (rates || []).find((r) => month <= r.until);
  return old ? old.monthly : monthly;
};
export const credited = (monthly, rates, startMonth, month) => {
  let sum = 0;
  for (let m = startMonth; m <= month; m = addMonths(m, 1)) sum += rateAt(monthly, rates, m);
  return sum;
};
// Neuer Verlauf, wenn ab `month` ein neuer Betrag gelten soll.
export const changeRate = (oldMonthly, rates, month) => {
  const until = addMonths(month, -1);
  const list = rates || [];
  if (list.length && list[list.length - 1].until >= until) return list;
  return [...list, { until, monthly: oldMonthly }];
};

// ---------- Auswertung ----------
export const sum = (list, key = 'amount') => list.reduce((t, x) => t + x[key], 0);
export const active = (list) => list.filter((x) => !x.archivedFrom);

const budgetAt = (cat, month) =>
  cat.archivedFrom && month >= cat.archivedFrom ? 0 : rateAt(cat.monthly, cat.rates, month);

export const monthOverview = (settings, expenses, month, currentMonth) => {
  const inMonth = expenses.filter((e) => monthOf(e.date) === month);
  const rows = settings.categories
    .map((cat) => {
      const spent = sum(inMonth.filter((e) => e.category === cat.id));
      const budget = budgetAt(cat, month);
      return { cat, spent, budget, left: budget - spent };
    })
    .filter((r) => r.budget > 0 || r.spent > 0 || (!r.cat.archivedFrom && month >= currentMonth));
  const budget = sum(rows, 'budget');
  const spent = sum(rows, 'spent');
  return { rows, budget, spent, left: budget - spent };
};

export const weekSpent = (expenses, categoryId, day) => {
  const { from, to } = weekOf(day);
  return sum(expenses.filter((e) => e.category === categoryId && e.date >= from && e.date <= to));
};

export const barLevel = (spent, budget) => {
  if (spent > budget) return 'over';
  return budget > 0 && spent * 100 >= budget * 80 ? 'near' : 'ok';
};

export const potState = (pot, settings, expenses, month) => {
  const spent = sum(expenses.filter((e) => e.category === pot.id));
  return { spent, balance: pot.start + credited(pot.monthly, pot.rates, settings.startMonth, month) - spent };
};

export const tradeRepublicAt = (settings, month) => {
  const tr = settings.tradeRepublic;
  const cash = tr.cashStart + credited(tr.cashMonthly, tr.cashRates, settings.startMonth, month);
  const etf = tr.etfStart + credited(tr.etfMonthly, tr.etfRates, settings.startMonth, month);
  return { cash, etf, total: cash + etf };
};
export const forecast = (settings, currentMonth) => {
  const year = [currentMonth, settings.startMonth].sort()[1].slice(0, 4);
  return { year, total: tradeRepublicAt(settings, `${year}-12`).total };
};

export const monthlyPlan = (s) => {
  const income = sum(s.income);
  const tr = s.tradeRepublic.cashMonthly + s.tradeRepublic.etfMonthly;
  const pots = sum(active(s.pots), 'monthly');
  const budgets = sum(active(s.categories), 'monthly');
  const contracts = sum(s.contracts);
  return { income, tr, pots, budgets, contracts, rest: income - tr - pots - budgets - contracts };
};

export const byNewest = (a, b) =>
  a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1;

// ---------- Backup ----------
export const BACKUP_APP = 'meine-finanzen';
export const makeBackup = (settings, expenses) => ({
  app: BACKUP_APP, version: 1, amountUnit: 'cent',
  exportedAt: new Date().toISOString(), settings, expenses,
});

// Prüft eine Backup-Datei streng. Wirft einen Fehler mit deutscher Meldung,
// bevor irgendetwas überschrieben wird.
export const readBackup = (text) => {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('Die Datei ist kein gültiges JSON.'); }
  if (!data || data.app !== BACKUP_APP || data.version !== 1 || data.amountUnit !== 'cent') {
    throw new Error('Das ist keine Backup-Datei dieser App.');
  }
  const fail = (what) => { throw new Error(`Die Datei ist beschädigt (${what}).`); };
  const int = (v, what, min = 0) =>
    Number.isSafeInteger(v) && v >= min && Math.abs(v) <= MAX_CENT ? v : fail(what);
  const str = (v, what) => (typeof v === 'string' && v.trim() ? v : fail(what));
  const arr = (v, what) => (Array.isArray(v) ? v : fail(what));
  const month = (v, what) => (isMonth(v) ? v : fail(what));
  const rates = (v) => arr(v ?? [], 'Verlauf').map((r) => ({
    until: month(r?.until, 'Verlauf'), monthly: int(r?.monthly, 'Verlauf'),
  }));
  const archived = (x) => (x.archivedFrom ? { archivedFrom: month(x.archivedFrom, 'Archiv') } : {});
  const named = (x, what) => ({ id: str(x?.id, what), name: str(x?.name, what) });

  const s = data.settings || fail('Einstellungen');
  const tr = s.tradeRepublic || fail('Trade Republic');
  const simple = (list, what) => arr(list, what).map((x) => ({ ...named(x, what), amount: int(x.amount, what) }));
  const settings = {
    startMonth: month(s.startMonth, 'Startmonat'),
    income: simple(s.income, 'Einnahmen'),
    tradeRepublic: {
      cashStart: int(tr.cashStart, 'Trade Republic'), etfStart: int(tr.etfStart, 'Trade Republic'),
      cashMonthly: int(tr.cashMonthly, 'Trade Republic'), etfMonthly: int(tr.etfMonthly, 'Trade Republic'),
      cashRates: rates(tr.cashRates), etfRates: rates(tr.etfRates),
      depot: tr.depot
        ? { amount: int(tr.depot.amount, 'Depotwert'), date: isDay(tr.depot.date) ? tr.depot.date : fail('Depotwert') }
        : null,
    },
    categories: arr(s.categories, 'Kategorien').map((c) => ({
      ...named(c, 'Kategorien'), monthly: int(c.monthly, 'Kategorien'),
      weekly: c.weekly == null ? null : int(c.weekly, 'Kategorien'), rates: rates(c.rates), ...archived(c),
    })),
    pots: arr(s.pots, 'Töpfe').map((p) => ({
      ...named(p, 'Töpfe'), monthly: int(p.monthly, 'Töpfe'),
      start: int(p.start, 'Töpfe', -MAX_CENT), rates: rates(p.rates), ...archived(p),
    })),
    contracts: simple(s.contracts, 'Verträge'),
  };
  const targets = new Set([...settings.categories, ...settings.pots].map((x) => x.id));
  if (targets.size !== settings.categories.length + settings.pots.length) fail('doppelte Kategorie');
  const ids = new Set();
  const expenses = arr(data.expenses, 'Ausgaben').map((e) => {
    const id = str(e?.id, 'Ausgaben');
    if (ids.has(id) || !isDay(e.date) || !targets.has(e.category)) fail('Ausgaben');
    ids.add(id);
    return {
      id, date: e.date, category: e.category, amount: int(e.amount, 'Ausgaben', 1),
      note: typeof e.note === 'string' ? e.note.slice(0, 80) : '',
      createdAt: Number.isFinite(e.createdAt) ? e.createdAt : 0,
    };
  });
  return { settings, expenses };
};
