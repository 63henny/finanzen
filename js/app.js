import * as db from './db.js';
import { startwerte } from './startwerte.js';
import { iconTile } from './icons.js';
import {
  today, monthOf, addMonths, addDays, weekOf, isDay, isMonth, monthName, monthLabel, dayLabel, weekdayLabel,
  euro, euroShort, toInput, parseAmount, sum, active, byNewest, changeRate,
  monthOverview, weekSpent, barLevel, potState, tradeRepublicAt, forecast, monthlyPlan,
  makeBackup, readBackup,
} from './logic.js';

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const sheet = $('#sheet');
const confirmBox = $('#confirm');
const toastBox = $('#toast');
const fileInput = $('#import-file');

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ESC[c]);
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const state = {
  settings: null, expenses: [], meta: {},
  tab: 'overview', planTab: 'plan', month: monthOf(today()), filter: null, query: '', day: today(),
};
const currentMonth = () => monthOf(today());
const targets = () => [...state.settings.categories, ...state.settings.pots];
const targetById = (id) => targets().find((t) => t.id === id);
const isPot = (id) => state.settings.pots.some((p) => p.id === id);
const targetName = (id) => (isPot(id) ? 'Topf: ' : '') + (targetById(id)?.name ?? 'Unbekannt');

// ---------- Kleine Helfer für die Oberfläche ----------
let toastTimer;
const toast = (text, action) => {
  clearTimeout(toastTimer);
  toastBox.textContent = text;
  if (action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = action.label;
    b.onclick = action.run;
    toastBox.append(b);
  }
  toastBox.classList.add('on');
  toastTimer = setTimeout(() => toastBox.classList.remove('on'), action ? 10000 : 2600);
};
// iOS kennt kein navigator.vibrate; ein Schalter-Element löst dort je nach iOS-Version ein Tippen aus.
const haptic = () => {
  try { if (navigator.vibrate) navigator.vibrate(10); else $('#haptic').click(); } catch { /* nur Komfort */ }
};
// Meldungen liegen unter einem offenen Sheet, deshalb dort direkt im Sheet anzeigen.
const guard = async (work) => {
  try { await work(); return true; } catch (err) {
    console.error(err);
    const text = 'Speichern hat nicht geklappt. Bitte noch einmal versuchen.';
    if (sheet.open) showError(text); else toast(text);
    return false;
  }
};
const saveSettings = async (change) => {
  const next = structuredClone(state.settings);
  change(next);
  await db.putSettings(next);
  state.settings = next;
  render();
};

const ask = ({ title, text, yes, danger = true }) =>
  new Promise((resolve) => {
    confirmBox.innerHTML = `<h2 id="confirm-title">${esc(title)}</h2><p id="confirm-text">${esc(text)}</p>
      <button type="button" class="button ${danger ? 'red' : ''}" value="yes">${esc(yes)}</button>
      <button type="button" class="button plain" value="no" autofocus>Abbrechen</button>`;
    // Antwort direkt beim Tippen liefern; `cancel` deckt die Escape-Taste ab.
    confirmBox.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      confirmBox.close();
      resolve(b.value === 'yes');
    };
    confirmBox.oncancel = () => resolve(false);
    confirmBox.showModal();
  });

const bar = (spent, budget, label) => {
  const width = budget > 0 ? Math.min(100, Math.max(0, (spent / budget) * 100)) : spent > 0 ? 100 : 0;
  return `<div class="bar" role="img" aria-label="${esc(label)}"><i class="${barLevel(spent, budget)}" style="width:${width}%"></i></div>`;
};
const arrow = (left) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${left ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg>`;
const monthNav = () => `<div class="months">
  <button type="button" class="arrow" data-act="month" data-id="-1" aria-label="Vorheriger Monat">${arrow(true)}</button>
  <button type="button" class="now" data-act="month" data-id="0" aria-label="${esc(monthLabel(state.month))}, zum aktuellen Monat">${esc(monthLabel(state.month))}</button>
  <button type="button" class="arrow" data-act="month" data-id="1" aria-label="Nächster Monat">${arrow(false)}</button></div>`;

// ---------- Übersicht ----------
const daysLeft = () => {
  const [y, m, d] = today().split('-').map(Number);
  return new Date(y, m, 0).getDate() - d + 1;
};
const expenseRow = (e) => {
  const cat = targetName(e.category);
  return `<button type="button" class="row" data-act="edit" data-id="${esc(e.id)}">${iconTile(e.category, targetById(e.category)?.name)}
    <span><b>${esc(e.note || cat)}</b>${e.note ? `<small>${esc(cat)}</small>` : ''}</span><span class="num">${euro(e.amount)}</span></button>`;
};
const dayTitle = (day) =>
  day === today() ? 'Heute' : day === addDays(today(), -1) ? 'Gestern' : `${weekdayLabel(day)}, ${dayLabel(day)}`;

const viewOverview = () => {
  const { settings, expenses, month } = state;
  const now = currentMonth();
  const o = monthOverview(settings, expenses, month, now);
  const name = month.slice(0, 4) === now.slice(0, 4) ? monthName(month) : monthLabel(month);
  const title = o.left < 0 ? `Überzogen im ${name}` : month < now ? `Übrig im ${name}` : `Noch frei im ${name}`;
  const days = daysLeft();

  // Die Wochenkarte zeigt immer die laufende Woche und beginnt jeden Montag von selbst bei null.
  const { from, to } = weekOf(today());
  const range = monthOf(from) === monthOf(to) ? `${Number(from.slice(8))}.–${dayLabel(to)}` : `${dayLabel(from)} – ${dayLabel(to)}`;
  const weeks = active(settings.categories).filter((c) => c.weekly).map((c) => {
    const spent = weekSpent(expenses, c.id, today());
    const left = c.weekly - spent;
    const label = c.id === 'essen' ? 'Essen' : c.name;
    return `<section class="card week"><div class="lead">${iconTile(c.id, c.name)}<div><h2>${esc(label)} diese Woche</h2>
      <p class="num"><b>${euro(spent)}</b> / ${euro(c.weekly)}</p></div></div>
      ${bar(spent, c.weekly, `${euro(spent)} von ${euro(c.weekly)} ausgegeben`)}
      <p class="split"><b class="${left < 0 ? 'neg' : ''}">${left < 0 ? `${euro(-left)} drüber` : `Noch ${euro(left)} bis Sonntag`}</b>
        <span class="muted num">${esc(range)}</span></p></section>`;
  }).join('');

  const rows = o.rows.map(({ cat, spent, budget, left }) => `<button type="button" class="budget" data-act="show" data-id="${esc(cat.id)}">
      ${iconTile(cat.id, cat.name)}<span><span class="name">${esc(cat.name)}</span>
      ${bar(spent, budget, `${euro(spent)} von ${euro(budget)} ausgegeben`)}
      <span class="split"><span class="muted num">${euro(spent)} / ${euro(budget)}</span><b class="num ${left < 0 ? 'neg' : ''}">${left < 0 ? `${euro(-left)} drüber` : `Noch ${euro(left)}`}</b></span></span></button>`).join('');

  const latest = monthExpenses().slice(0, 3);
  const recent = latest.length ? `<div class="sub split"><h2>Letzte Ausgaben</h2><button type="button" data-act="tab" data-id="history">Alle anzeigen</button></div>
    <div class="group">${latest.map(expenseRow).join('')}</div>` : '';

  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const install = ios && !navigator.standalone
    ? '<p class="notice"><b>Erst installieren, dann eintragen:</b> Tippe in Safari auf „Teilen“ und dann auf „Zum Home-Bildschirm“. Einträge aus Safari erscheinen nicht in der installierten App.</p>' : '';
  const fresh = !settings.income.length && !o.budget && !settings.pots.length;
  const setup = fresh ? `<section class="card setup"><h2>Willkommen</h2><p class="muted">Importiere deine Startwerte-Datei oder ein Backup. Du kannst auch alles von Hand unter Plan → Einstellungen eintragen.</p>
    <button type="button" class="button" data-act="import">Startwerte importieren</button></section>` : '';
  const width = o.budget > 0 ? Math.min(100, (o.spent / o.budget) * 100) : 0;

  return `<header class="head ${weeks ? 'tall' : ''}">${monthNav()}<div class="hero"><p>${esc(title)}</p>
      <p class="big ${o.left < 0 ? 'alert' : ''}">${euro(Math.abs(o.left))}</p>
      <div class="bar light" aria-hidden="true"><i style="width:${width}%"></i></div>
      <p class="split"><span>${euro(o.spent)} von ${euro(o.budget)} ausgegeben</span>${month === now ? `<span class="num">${days === 1 ? 'letzter Tag' : `noch ${days} Tage`}</span>` : ''}</p></div></header>
    <div class="body ${weeks ? 'over' : ''}">${weeks}${install}${setup}<div class="sub split"><h2>Budgets</h2><span class="muted num">${euroShort(o.budget)} pro Monat</span></div>
      ${rows ? `<div class="group">${rows}</div>` : '<p class="empty">Keine Budgets in diesem Monat.</p>'}${recent}</div>`;
};

// ---------- Töpfe & Sparen ----------
const viewPots = () => {
  const { settings, expenses } = state;
  const now = currentMonth();
  // Vor dem Startmonat wächst nichts; danach kommt die Gutschrift an jedem 1. des Monats.
  const next = now < settings.startMonth ? settings.startMonth : addMonths(now, 1);
  const nextDay = `1. ${monthLabel(next)}`;
  const list = active(settings.pots).map((p) => ({ p, ...potState(p, settings, expenses, now) }));
  const pots = list.map(({ p, spent, balance }) => `<div class="pot">${iconTile(p.id, p.name)}
      <div><h3 class="name">${esc(p.name)}</h3><p class="muted">+${euroShort(p.monthly)} pro Monat<br>${euro(spent)} ausgegeben</p></div>
      <p class="sumup num ${balance < 0 ? 'neg' : ''}">${euro(balance)}</p></div>`).join('');

  const tr = tradeRepublicAt(settings, now);
  const t = settings.tradeRepublic;
  const share = tr.total > 0 ? Math.round((tr.cash / tr.total) * 100) : 0;
  const f = forecast(settings, now);
  const account = (id, name, cents, monthly, hint = '') => `<div class="pot">${iconTile(id)}<div><h3 class="name">${name}</h3><p class="muted">${hint}+${euroShort(monthly)} pro Monat</p></div><p class="sumup num">${euro(cents)}</p></div>`;

  let depot = `<button type="button" class="item" data-act="depot"><span>Echter ETF-Depotwert<small>Mit dem eingezahlten Betrag vergleichen</small></span><span class="action">Eintragen</span></button>`;
  if (t.depot) {
    const paid = tradeRepublicAt(settings, monthOf(t.depot.date)).etf;
    const diff = t.depot.amount - paid;
    const pct = paid > 0 ? ` (${diff < 0 ? '−' : '+'}${(Math.abs(diff / paid) * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 })} %)` : '';
    depot = `<button type="button" class="item" data-act="depot"><span>Echter ETF-Depotwert<small><span class="${diff < 0 ? 'neg' : 'plus-text'}">${diff < 0 ? '' : '+'}${euro(diff)}${pct}</span> gegenüber ${euro(paid)} eingezahlt<br>Stand ${esc(dayLabel(t.depot.date))} ${t.depot.date.slice(0, 4)}</small></span><b class="num">${euro(t.depot.amount)}</b></button>`;
  }

  const total = sum(list, 'balance');
  const potMonthly = sum(active(settings.pots), 'monthly');
  return `<header class="head tall"><h1>Töpfe &amp; Sparen</h1><div class="hero"><p>In deinen Töpfen</p>
      <p class="big ${total < 0 ? 'alert' : ''}">${euro(total)}</p>
      <p>Nächste Gutschrift: +${euroShort(potMonthly)} am ${esc(nextDay)}</p></div></header>
    <div class="body over">${pots ? `<div class="group">${pots}</div>` : '<p class="card muted">Noch keine Töpfe. Du legst sie unter Plan → Einstellungen an.</p>'}
      <h2 class="sub">Trade Republic</h2>
      <div class="group"><section class="total"><p class="muted">Gesamt</p><p class="big">${euro(tr.total)}</p>
        <div class="bar" role="img" aria-label="Cash ${share} %, ETF ${100 - share} %">${tr.cash > 0 ? `<i style="flex:${tr.cash}"></i>` : ''}${tr.etf > 0 ? `<i class="second" style="flex:${tr.etf}"></i>` : ''}</div>
        ${tr.total > 0 ? `<p class="muted key"><span>Cash ${share} %</span><span class="second">ETF ${100 - share} %</span></p>` : ''}</section>
        ${account('cash', 'Cash', tr.cash, t.cashMonthly, 'Notgroschen<br>')}${account('etf', 'ETF eingezahlt', tr.etf, t.etfMonthly)}${depot}</div>
      <p class="notice"><b>Nächste Gutschrift: +${euroShort(t.cashMonthly + t.etfMonthly)} am ${esc(nextDay)}.</b> Ende ${f.year} liegst du bei etwa ${euroShort(f.total)} eingezahlt (ohne Zinsen und Kursgewinne).</p></div>`;
};

// ---------- Verlauf ----------
const monthExpenses = () => state.expenses.filter((e) => monthOf(e.date) === state.month).sort(byNewest);
const historyList = () => {
  const q = state.query.trim().toLocaleLowerCase('de');
  const list = monthExpenses().filter((e) =>
    (!state.filter || e.category === state.filter) && (!q || e.note.toLocaleLowerCase('de').includes(q)));
  const filtered = state.filter || q;
  const days = [...new Set(list.map((e) => e.date))].map((day) => {
    const own = list.filter((e) => e.date === day);
    return `<div class="day split"><h2>${esc(dayTitle(day))}</h2><span class="num">${euro(sum(own))}</span></div>
      <ul class="group">${own.map((e) => `<li class="swipe"><button type="button" class="del" data-act="delete" data-id="${esc(e.id)}">Löschen</button>${expenseRow(e)}</li>`).join('')}</ul>`;
  }).join('');
  const empty = filtered
    ? '<p class="empty">Keine passenden Einträge in diesem Monat.</p>'
    : `<div class="empty"><p>Noch keine Ausgaben im ${esc(monthLabel(state.month))}.</p><button type="button" class="button" data-act="add">Ausgabe eintragen</button></div>`;
  return {
    html: days || empty,
    sum: `<span>Summe${filtered ? ' (gefiltert)' : ''}</span><span class="num">${euro(sum(list))}</span>`,
  };
};
const viewHistory = () => {
  const used = new Set(monthExpenses().map((e) => e.category));
  if (state.filter) used.add(state.filter);
  const chips = [['', 'Alle'], ...targets().filter((t) => used.has(t.id)).map((t) => [t.id, targetName(t.id)])]
    .map(([id, name]) => `<button type="button" class="chip ${id && isPot(id) ? 'pot-chip' : ''}" data-act="filter" data-id="${esc(id)}" aria-pressed="${(state.filter ?? '') === id}">${esc(name)}</button>`).join('');
  const l = historyList();
  return `<header class="head slim">${monthNav()}
      <input class="search" type="search" placeholder="Notiz suchen" aria-label="Notiz suchen" value="${esc(state.query)}" enterkeyhint="search" autocomplete="off"></header>
    <div class="body history-body">${used.size ? `<div class="chips scroll">${chips}</div>` : ''}
      <div id="list">${l.html}</div></div>
    <div class="sumbar"><div id="sum">${l.sum}</div></div>`;
};
const refreshList = () => {
  const l = historyList();
  $('#list').innerHTML = l.html;
  $('#sum').innerHTML = l.sum;
};

// ---------- Plan und Einstellungen ----------
const item = (act, id, name, value, small = '', icon = '') =>
  `<button type="button" class="item nav" data-act="${act}" data-id="${esc(id)}">${icon}<span class="grow">${esc(name)}${small ? `<small>${esc(small)}</small>` : ''}</span><span class="num">${esc(value)}</span></button>`;
const addItem = (act, label) => `<button type="button" class="item link" data-act="${act}" data-id="">${esc(label)}</button>`;
const sumItem = (label, cents) => `<div class="item sum"><span>${esc(label)}</span><span class="num">${euroShort(cents)}</span></div>`;
const contractGroup = () => `<div class="group">${state.settings.contracts.map((c) => item('contract', c.id, c.name, euroShort(c.amount))).join('')}
  ${sumItem('Gesamt', sum(state.settings.contracts))}${addItem('contract', 'Vertrag hinzufügen')}</div>`;

const viewPlan = () => {
  const s = state.settings;
  const p = monthlyPlan(s);
  const parts = [
    ['Trade Republic', p.tr, '#0b5d63'], ['Töpfe', p.pots, '#5463c4'], ['Alltag (Budgets)', p.budgets, '#2f9aa0'],
    ['Verträge', p.contracts, '#b0507a'], ['Luft (Rest)', p.rest, '#9db3b5'],
  ];
  const pct = (c) => (p.income > 0 ? `${Math.round((c / p.income) * 100).toLocaleString('de-DE').replace('-', '−')} %` : '');
  return `<div class="group"><section class="total"><p class="muted">Einnahmen gesamt</p><p class="big">${euroShort(p.income)}</p>
        <p class="muted">${esc(s.income.map((i) => `${i.name} ${euroShort(i.amount)}`).join(' + '))}</p>
        <div class="bar stack" aria-hidden="true">${parts.filter(([, c]) => c > 0).map(([, c, color]) => `<i style="flex:${c};--c:${color}"></i>`).join('')}</div></section>
      ${parts.map(([name, c, color]) => `<div class="item"><i class="dot" style="--c:${color}"></i><span class="grow">${esc(name)}</span><b class="num ${c < 0 ? 'neg' : ''}">${euroShort(c)}</b><span class="muted num pct">${pct(c)}</span></div>`).join('')}</div>
    ${p.rest < 0 ? `<p class="notice neg">Dein Plan liegt ${euroShort(-p.rest)} über deinen Einnahmen.</p>` : ''}
    <h2 class="sub">Verträge</h2>${contractGroup()}`;
};

const viewSettings = () => {
  const s = state.settings;
  const t = s.tradeRepublic;
  const last = state.meta.lastExport;
  return `<h2 class="sub">Einnahmen</h2><div class="group">${s.income.map((i) => item('income', i.id, i.name, euroShort(i.amount))).join('')}${addItem('income', 'Einnahme hinzufügen')}</div>
    <h2 class="sub">Kategorien und Budgets</h2><div class="group">${active(s.categories).map((c) => item('category', c.id, c.name, euroShort(c.monthly), c.weekly ? `${euroShort(c.weekly)} pro Woche` : '', iconTile(c.id, c.name))).join('')}${addItem('category', 'Kategorie hinzufügen')}</div>
    <h2 class="sub">Töpfe</h2><div class="group">${active(s.pots).map((p) => item('pot', p.id, p.name, `+${euroShort(p.monthly)}`, `Startguthaben ${euroShort(p.start)}`, iconTile(p.id, p.name))).join('')}${addItem('pot', 'Topf hinzufügen')}</div>
    <h2 class="sub">Trade Republic</h2><div class="group">${item('trade', 'cash', 'Cash (Notgroschen)', `+${euroShort(t.cashMonthly)}`, `Startwert ${euroShort(t.cashStart)}`, iconTile('cash'))}${item('trade', 'etf', 'ETF', `+${euroShort(t.etfMonthly)}`, `Startwert ${euroShort(t.etfStart)}`, iconTile('etf'))}</div>
    <h2 class="sub">Verträge</h2>${contractGroup()}
    <h2 class="sub">Start der Gutschriften</h2><div class="group">${item('start', '', 'Startmonat', monthLabel(s.startMonth), 'Töpfe und Trade Republic')}</div>
    <h2 class="sub">Daten</h2><div class="group">
      <button type="button" class="item link" data-act="export"><span>Daten exportieren<small>${last ? `Letztes Backup: ${esc(dayLabel(last))} ${last.slice(0, 4)}` : 'Noch kein Backup erstellt'}</small></span></button>
      <button type="button" class="item link" data-act="import">Daten importieren</button>
      <button type="button" class="item danger" data-act="wipe">Alle Daten löschen</button></div>
    <p class="muted">Alle Daten liegen nur auf diesem Gerät. Wenn du die App vom Home-Bildschirm löschst, sind sie weg. Erstelle deshalb ab und zu ein Backup.</p>`;
};
const viewPlanTab = () => `<header class="head slim"><h1>Plan</h1><div class="segment">
    <button type="button" data-act="plantab" data-id="plan" aria-pressed="${state.planTab === 'plan'}">Monatsplan</button>
    <button type="button" data-act="plantab" data-id="settings" aria-pressed="${state.planTab === 'settings'}">Einstellungen</button></div></header>
  <div class="body">${state.planTab === 'plan' ? viewPlan() : viewSettings()}</div>`;

const VIEWS = { overview: viewOverview, pots: viewPots, history: viewHistory, plan: viewPlanTab };
const render = (toTop = false) => {
  const chipScroll = $('.chips.scroll')?.scrollLeft ?? 0;
  view.innerHTML = VIEWS[state.tab]();
  if (toTop) view.scrollTop = 0;
  const chips = $('.chips.scroll');
  if (chips) chips.scrollLeft = chipScroll;
  for (const b of document.querySelectorAll('#tabs [data-id]')) {
    if (b.dataset.id === state.tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
};

// ---------- Sheets ----------
// Öffnen und Fokussieren passiert direkt im Tippen, sonst zeigt iOS die Tastatur nicht.
const openSheet = (html, onSubmit, focusSel) => {
  sheet.innerHTML = html;
  const form = $('form', sheet);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = $('.button', form);
    if (button.disabled) return;
    button.disabled = true;
    try { await onSubmit(form); } catch (err) {
      console.error(err);
      showError('Speichern hat nicht geklappt. Bitte noch einmal versuchen.');
    } finally { button.disabled = false; }
  };
  sheet.showModal();
  if (focusSel) $(focusSel, sheet)?.focus({ preventScroll: true });
  else document.activeElement?.blur();
};
const showError = (text) => { const el = $('.error', sheet); if (el) el.textContent = text; };
const sheetFrame = (title, fields, button) => `<form novalidate autocomplete="off">
  <header><button type="button" data-act="close">Abbrechen</button><h2 id="sheet-title">${esc(title)}</h2></header>
  <div class="fields">${fields}</div>
  <footer><p class="error" role="alert"></p><button type="submit" class="button">${esc(button)}</button></footer></form>`;

const openExpense = (expense) => {
  const options = [...active(state.settings.categories), ...active(state.settings.pots)];
  if (expense && !options.some((o) => o.id === expense.category)) options.push(targetById(expense.category));
  const wanted = expense?.category ?? state.meta.lastCategory;
  const selected = options.some((o) => o.id === wanted) ? wanted : options[0]?.id;
  const chips = options.map((o) => `<button type="button" role="radio" class="pick ${isPot(o.id) ? 'pot-chip' : ''}" data-act="pick" data-id="${esc(o.id)}" aria-checked="${o.id === selected}">${iconTile(o.id, o.name)}<span>${esc(targetName(o.id))}</span></button>`).join('');
  const fields = `<div class="amount"><input class="big" name="amount" type="text" inputmode="decimal" placeholder="0,00" aria-label="Betrag in Euro" maxlength="14" value="${expense ? toInput(expense.amount) : ''}"><span class="big" aria-hidden="true">€</span></div>
    <div class="picks" role="radiogroup" aria-label="Kategorie">${chips}</div>
    <div class="two"><div class="field"><label for="f-note">Notiz (optional)</label><input id="f-note" name="note" type="text" maxlength="80" placeholder="z. B. Rewe" value="${esc(expense?.note ?? '')}"></div>
    <div class="field"><label for="f-date">Datum</label><input id="f-date" name="date" type="date" value="${expense?.date ?? today()}"></div></div>
    ${expense ? `<button type="button" class="remove" data-act="delete" data-id="${esc(expense.id)}">Eintrag löschen</button>` : ''}`;

  openSheet(sheetFrame(expense ? 'Ausgabe bearbeiten' : 'Ausgabe eintragen', fields, expense ? 'Speichern' : 'Eintragen'), async (form) => {
    const amount = parseAmount(form.elements.amount.value);
    const category = $('[aria-checked=true]', form)?.dataset.id;
    const date = form.elements.date.value;
    if (!amount || amount < 0) { form.elements.amount.focus(); return showError('Gib einen Betrag ein, zum Beispiel 12,50.'); }
    if (!category) return showError('Wähle eine Kategorie. Neue legst du unter Plan → Einstellungen an.');
    if (!isDay(date)) return showError('Wähle ein gültiges Datum.');
    haptic();
    const saved = {
      id: expense?.id ?? newId(), date, category, amount,
      note: form.elements.note.value.trim().slice(0, 80), createdAt: expense?.createdAt ?? Date.now(),
    };
    const meta = expense ? state.meta : { ...state.meta, lastCategory: category };
    await db.putExpense(saved, meta);
    state.expenses = [...state.expenses.filter((e) => e.id !== saved.id), saved];
    state.meta = meta;
    sheet.close();
    render();
    toast(expense ? 'Änderung gespeichert' : `${euro(amount)} bei ${targetName(category)} eingetragen`);
  }, expense ? null : '[name=amount]');
};

const removeExpense = async (id) => {
  const e = state.expenses.find((x) => x.id === id);
  if (!e) return;
  const ok = await ask({ title: 'Eintrag löschen?', text: `${euro(e.amount)} · ${e.note || targetName(e.category)} · ${dayLabel(e.date)}`, yes: 'Löschen' });
  if (!ok) return closeSwipes();
  if (await guard(() => db.deleteExpense(id))) {
    state.expenses = state.expenses.filter((x) => x.id !== id);
    sheet.close();
    render();
    toast('Eintrag gelöscht');
  }
};

// Allgemeines Formular für alle Einstellungen.
// Felder: { key, label, type: 'text' | 'money' | 'month' | 'date', value, hint, optional, negative }
let formRemove = null;
const openForm = ({ title, fields, rateChoice, onSave, onRemove }) => {
  formRemove = onRemove;
  const html = fields.map((f) => {
    const id = `f-${f.key}`;
    const value = f.type === 'money' ? toInput(f.value) : f.value ?? '';
    // Das iPhone-Zahlenfeld hat kein Minus, deshalb dort die normale Tastatur, wo Minus erlaubt ist.
    const attrs = f.type === 'money' ? `type="text" inputmode="${f.negative ? 'text' : 'decimal'}" maxlength="14"` : `type="${f.type}" ${f.type === 'text' ? 'maxlength="40"' : ''}`;
    return `<div class="field"><label for="${id}">${esc(f.label)}</label><div class="${f.type === 'money' ? 'money' : ''}"><input id="${id}" name="${f.key}" ${attrs} value="${esc(value)}"></div>${f.hint ? `<p class="hint">${esc(f.hint)}</p>` : ''}</div>`;
  }).join('');
  const choice = rateChoice ? `<div><p class="legend">Ein neuer Monatsbetrag gilt</p><div class="chips" role="radiogroup" aria-label="Ein neuer Monatsbetrag gilt">
      <button type="button" role="radio" class="chip" data-act="pick" data-id="now" aria-checked="true">ab ${esc(monthName(currentMonth()))}</button>
      <button type="button" role="radio" class="chip" data-act="pick" data-id="all" aria-checked="false">rückwirkend ab Start</button></div></div>` : '';
  const remove = onRemove ? '<button type="button" class="remove" data-act="form-remove">Löschen</button>' : '';
  openSheet(sheetFrame(title, html + choice + remove, 'Speichern'), async (form) => {
    const out = {};
    for (const f of fields) {
      const input = form.elements[f.key];
      const raw = input.value.trim();
      const bad = (text) => { input.focus(); showError(text); };
      if (f.type === 'money') {
        if (!raw && f.optional) { out[f.key] = null; continue; }
        const cents = raw ? parseAmount(raw) : null;
        if (cents === null || (cents < 0 && !f.negative)) return bad(`${f.label}: Gib einen Betrag ein, zum Beispiel 150 oder 12,50.`);
        out[f.key] = cents;
      } else {
        if (f.type === 'text' && !raw) return bad(`${f.label} fehlt.`);
        if (f.type === 'month' && !isMonth(raw)) return bad('Gib den Monat als JJJJ-MM ein, zum Beispiel 2027-01.');
        if (f.type === 'date' && !isDay(raw)) return bad('Wähle ein gültiges Datum.');
        out[f.key] = raw;
      }
    }
    const retro = $('[aria-checked=true]', form)?.dataset.id === 'all';
    await onSave(out, retro);
    sheet.close();
    toast('Gespeichert');
  });
};
const nextRates = (oldMonthly, newMonthly, rates, retro) =>
  oldMonthly === newMonthly ? rates : retro ? [] : changeRate(oldMonthly, rates, currentMonth());
const creditsRunning = () => state.settings.startMonth < currentMonth();

// Einnahmen und Verträge: Name + Betrag
const editSimple = (key, id, word, label) => {
  const old = state.settings[key].find((x) => x.id === id);
  openForm({
    title: old ? `${word} bearbeiten` : label,
    fields: [
      { key: 'name', label: 'Name', type: 'text', value: old?.name },
      { key: 'amount', label: 'Betrag pro Monat', type: 'money', value: old?.amount },
    ],
    onSave: (v) => saveSettings((s) => {
      if (old) Object.assign(s[key].find((x) => x.id === id), v);
      else s[key].push({ id: newId(), ...v });
    }),
    onRemove: old && (async () => {
      if (!(await ask({ title: `„${old.name}“ löschen?`, text: `${euroShort(old.amount)} pro Monat fallen aus deinem Plan.`, yes: 'Löschen' }))) return false;
      await saveSettings((s) => { s[key] = s[key].filter((x) => x.id !== id); });
    }),
  });
};

// Kategorien und Töpfe. Gibt es schon Ausgaben, bleibt der Name im Verlauf erhalten (archiviert).
const removeTarget = (key, old) => async () => {
  const used = state.expenses.filter((e) => e.category === old.id).length;
  const text = used ? `Die ${used === 1 ? 'eine Ausgabe bleibt' : `${used} Ausgaben bleiben`} im Verlauf erhalten.` : 'Es gibt dazu noch keine Ausgaben.';
  if (!(await ask({ title: `„${old.name}“ löschen?`, text, yes: 'Löschen' }))) return false;
  await saveSettings((s) => {
    if (used) s[key].find((x) => x.id === old.id).archivedFrom = currentMonth();
    else s[key] = s[key].filter((x) => x.id !== old.id);
  });
};
const beforeNow = () => [{ until: addMonths(currentMonth(), -1), monthly: 0 }];
const editCategory = (id) => {
  const old = state.settings.categories.find((x) => x.id === id);
  openForm({
    title: old ? 'Kategorie bearbeiten' : 'Kategorie hinzufügen',
    fields: [
      { key: 'name', label: 'Name', type: 'text', value: old?.name },
      { key: 'monthly', label: 'Budget pro Monat', type: 'money', value: old?.monthly, hint: `Gilt ab ${monthName(currentMonth())}. Frühere Monate bleiben, wie sie waren.` },
      { key: 'weekly', label: 'Wochenbudget (optional)', type: 'money', value: old?.weekly, optional: true, hint: 'Zeigt in der Übersicht zusätzlich einen Balken von Montag bis Sonntag.' },
    ],
    onSave: (v) => saveSettings((s) => {
      v.weekly = v.weekly || null;
      if (!old) return s.categories.push({ id: newId(), ...v, rates: beforeNow() });
      Object.assign(s.categories.find((x) => x.id === id), v, { rates: nextRates(old.monthly, v.monthly, old.rates, false) });
    }),
    onRemove: old && removeTarget('categories', old),
  });
};
const editPot = (id) => {
  const old = state.settings.pots.find((x) => x.id === id);
  openForm({
    title: old ? 'Topf bearbeiten' : 'Topf hinzufügen',
    fields: [
      { key: 'name', label: 'Name', type: 'text', value: old?.name },
      { key: 'monthly', label: 'Betrag pro Monat', type: 'money', value: old?.monthly },
      { key: 'start', label: 'Startguthaben', type: 'money', value: old?.start ?? 0, negative: true },
    ],
    rateChoice: old && creditsRunning(),
    onSave: (v, retro) => saveSettings((s) => {
      if (!old) return s.pots.push({ id: newId(), ...v, rates: beforeNow() });
      Object.assign(s.pots.find((x) => x.id === id), v, { rates: nextRates(old.monthly, v.monthly, old.rates, retro) });
    }),
    onRemove: old && removeTarget('pots', old),
  });
};
const editTrade = (kind) => {
  const t = state.settings.tradeRepublic;
  openForm({
    title: kind === 'cash' ? 'Cash (Notgroschen)' : 'ETF',
    fields: [
      { key: 'start', label: 'Startwert', type: 'money', value: t[`${kind}Start`], hint: `Stand vor der ersten Gutschrift im ${monthLabel(state.settings.startMonth)}` },
      { key: 'monthly', label: 'Betrag pro Monat', type: 'money', value: t[`${kind}Monthly`] },
    ],
    rateChoice: creditsRunning(),
    onSave: (v, retro) => saveSettings((s) => {
      const n = s.tradeRepublic;
      n[`${kind}Rates`] = nextRates(n[`${kind}Monthly`], v.monthly, n[`${kind}Rates`], retro);
      n[`${kind}Start`] = v.start;
      n[`${kind}Monthly`] = v.monthly;
    }),
  });
};
const editDepot = () => {
  const old = state.settings.tradeRepublic.depot;
  openForm({
    title: 'ETF-Depotwert',
    fields: [
      { key: 'amount', label: 'Aktueller Wert laut Trade Republic', type: 'money', value: old?.amount },
      { key: 'date', label: 'Stand vom', type: 'date', value: today() },
    ],
    onSave: (v) => saveSettings((s) => { s.tradeRepublic.depot = v; }),
    onRemove: old && (() => saveSettings((s) => { s.tradeRepublic.depot = null; })),
  });
};
const editStart = () => openForm({
  title: 'Startmonat',
  fields: [{ key: 'startMonth', label: 'Erster Monat mit Gutschrift', type: 'month', value: state.settings.startMonth, hint: 'Ändert die Kontostände aller Töpfe und von Trade Republic.' }],
  onSave: (v) => saveSettings((s) => { s.startMonth = v.startMonth; }),
});

// ---------- Backup ----------
const exportData = async () => {
  const name = `finanzen-backup-${today()}.json`;
  const file = new File([JSON.stringify(makeBackup(state.settings, state.expenses), null, 2)], name, { type: 'application/json' });
  let shared = false;
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); shared = true; } catch (err) { if (err.name === 'AbortError') return; }
  }
  if (!shared) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  const meta = { ...state.meta, lastExport: today() };
  if (await guard(() => db.putMeta(meta))) {
    state.meta = meta;
    render();
    toast('Backup erstellt');
  }
};
fileInput.onchange = async () => {
  const file = fileInput.files[0];
  fileInput.value = '';
  if (!file) return;
  let data;
  try { data = readBackup(await file.text()); } catch (err) { return toast(err.message); }
  const n = (x) => `${x} ${x === 1 ? 'Ausgabe' : 'Ausgaben'}`;
  const ok = await ask({
    title: 'Backup importieren?', yes: 'Importieren',
    text: `Die Datei enthält ${n(data.expenses.length)}. Sie ersetzt alle Einstellungen und die ${n(state.expenses.length)}, die jetzt in der App sind.`,
  });
  if (ok && await guard(() => db.replaceAll(data.settings, data.expenses, state.meta))) {
    Object.assign(state, data, { filter: null, query: '' });
    render();
    toast('Backup importiert');
  }
};
const wipe = async () => {
  const count = state.expenses.length;
  if (!(await ask({ title: 'Alle Daten löschen?', text: `${count} ${count === 1 ? 'Ausgabe' : 'Ausgaben'} und alle Einstellungen werden gelöscht. Erstelle vorher am besten ein Backup.`, yes: 'Weiter' }))) return;
  if (!(await ask({ title: 'Wirklich alles löschen?', text: 'Das lässt sich nicht rückgängig machen. Die App ist danach leer.', yes: 'Endgültig löschen' }))) return;
  const settings = startwerte();
  if (await guard(() => db.replaceAll(settings, [], {}))) {
    Object.assign(state, { settings, expenses: [], meta: {}, filter: null, query: '', month: currentMonth() });
    render(true);
    toast('Alle Daten gelöscht');
  }
};

// ---------- Aktionen ----------
const ACTIONS = {
  tab: (id) => { const same = state.tab === id; state.tab = id; if (!same) { state.filter = null; state.query = ''; } render(true); },
  plantab: (id) => { state.planTab = id; render(true); },
  month: (id) => { state.month = id === '0' ? currentMonth() : addMonths(state.month, Number(id)); render(); },
  show: (id) => { state.tab = 'history'; state.filter = id; state.query = ''; render(true); },
  filter: (id) => { state.filter = id || null; render(); },
  add: () => openExpense(null),
  edit: (id) => openExpense(state.expenses.find((e) => e.id === id)),
  delete: removeExpense,
  close: () => sheet.close(),
  pick: (_, el) => { for (const c of el.parentElement.children) c.setAttribute('aria-checked', c === el); },
  'form-remove': async () => {
    let done;
    if (await guard(async () => { done = await formRemove(); }) && done !== false) { sheet.close(); toast('Gelöscht'); }
  },
  income: (id) => editSimple('income', id, 'Einnahme', 'Einnahme hinzufügen'),
  contract: (id) => editSimple('contracts', id, 'Vertrag', 'Vertrag hinzufügen'),
  category: editCategory, pot: editPot, trade: editTrade, start: editStart, depot: editDepot,
  export: exportData, import: () => fileInput.click(), wipe,
};
document.addEventListener('click', (e) => {
  if (!state.settings) return;
  const el = e.target.closest('[data-act]');
  if (el) ACTIONS[el.dataset.act](el.dataset.id, el);
  else if (e.target === sheet) sheet.close();
});
view.addEventListener('input', (e) => {
  if (e.target.matches('.search')) { state.query = e.target.value; refreshList(); }
});

// ---------- Wischen zum Löschen ----------
let swipe = null;
const OPEN = -96;
const setSwipe = (row, x) => {
  row.style.transform = x ? `translateX(${x}px)` : '';
  row.parentElement.classList.toggle('moved', x < 0);
};
const closeSwipes = (except) => {
  for (const li of view.querySelectorAll('.swipe.moved')) if (li !== except) setSwipe($('.row', li), 0);
};
view.addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.swipe .row');
  if (!e.target.closest('.del')) closeSwipes(row?.parentElement);
  swipe = row && e.isPrimary ? { row, x: e.clientX, y: e.clientY, from: row.parentElement.classList.contains('moved') ? OPEN : 0, on: false, at: 0 } : null;
});
view.addEventListener('pointermove', (e) => {
  if (!swipe) return;
  const dx = e.clientX - swipe.x;
  if (!swipe.on) {
    if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - swipe.y)) return;
    swipe.on = true;
    swipe.row.classList.add('drag');
    swipe.row.setPointerCapture(e.pointerId);
  }
  swipe.at = Math.max(OPEN * 1.3, Math.min(0, swipe.from + dx));
  setSwipe(swipe.row, swipe.at);
});
const endSwipe = () => {
  if (!swipe) return;
  const { row, on, at, from } = swipe;
  swipe = null;
  row.classList.remove('drag');
  if (on) setSwipe(row, at < OPEN / 2 ? OPEN : 0);
  else if (from) setSwipe(row, 0);
  if (on || from) {
    // Das Antippen nach dem Wischen soll nicht den Eintrag öffnen.
    const stop = (ev) => { if (ev.target.closest('.row')) { ev.stopPropagation(); ev.preventDefault(); } };
    view.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => view.removeEventListener('click', stop, { capture: true }), 60);
  }
};
view.addEventListener('pointerup', endSwipe);
view.addEventListener('pointercancel', endSwipe);

// ---------- Tastatur: Sheet bleibt über der iPhone-Tastatur ----------
const vv = window.visualViewport;
if (vv) {
  const fit = () => {
    const root = document.documentElement;
    root.style.setProperty('--vv-top', `${vv.offsetTop}px`);
    root.style.setProperty('--vv-height', `${vv.height}px`);
    root.classList.toggle('keyboard', window.innerHeight - vv.height > 120);
  };
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  fit();
}

// ---------- Neuer Tag oder Monat, während die App offen war ----------
const checkDay = () => {
  if (!state.settings || state.day === today()) return;
  if (state.month === monthOf(state.day)) state.month = currentMonth();
  state.day = today();
  render();
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkDay(); });
setInterval(checkDay, 60000);

// ---------- Start ----------
const start = async () => {
  try {
    const data = await db.load();
    if (!data.settings) {
      data.settings = startwerte();
      await db.putSettings(data.settings);
    }
    Object.assign(state, data);
    render();
    navigator.storage?.persist?.().catch(() => {});
  } catch (err) {
    console.error(err);
    view.innerHTML = `<header class="head slim"><h1>Meine Finanzen</h1></header><div class="body"><p class="notice">Deine Daten konnten gerade nicht geladen werden. Sie wurden nicht verändert. Schließe die App ganz und öffne sie noch einmal. Im privaten Modus von Safari funktioniert die Speicherung nicht.</p></div>`;
  }
};
await start();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (e) => {
    if (e.data === 'updated') toast('Neue Version verfügbar', { label: 'Neu laden', run: () => location.reload() });
  });
  try {
    const hadWorker = !!navigator.serviceWorker.controller;
    await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    if (hadWorker) navigator.serviceWorker.controller?.postMessage('check');
  } catch (err) { console.warn('Offline-Modus nicht verfügbar', err); }
}
