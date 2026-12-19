// Linien-Icons und Farben für Kategorien und Töpfe. Selbst angelegte bekommen ihren Anfangsbuchstaben.
const ICONS = {
  essen: ['#0e7c7b', '<path d="M6.5 4v5.5a2.5 2.5 0 0 0 5 0V4M9 4v16M17.5 20v-6H15V8.5C15 6 16 4 17.5 4z"/>'],
  drogerie: ['#3b6fb6', '<path d="M8 10h8v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1zM10.5 10V7h3v3M12 7V4.5h3.5M8 14h8"/>'],
  freizeit: ['#7a55b3', '<path d="M4 7.5h16V10a2 2 0 0 0 0 4v2.5H4V14a2 2 0 0 0 0-4zM14 7.5v9"/>'],
  friseur: ['#b0507a', '<circle cx="6.5" cy="7" r="2.5"/><circle cx="6.5" cy="17" r="2.5"/><path d="M8.7 8.3 20 17M8.7 15.7 20 7"/>'],
  gesundheit: ['#3f8250', '<path d="M12 19.5S4.5 15 4.5 9.7A4 4 0 0 1 12 7.6a4 4 0 0 1 7.5 2.1C19.5 15 12 19.5 12 19.5z"/>'],
  sport: ['#5463c4', '<path d="M7.5 12h9M7.5 7.5v9M16.5 7.5v9M4.5 10v4M19.5 10v4"/>'],
  urlaub: ['#1f7fa6', '<circle cx="12" cy="12" r="3.5"/><path d="M12 4v1.5M12 18.5V20M4 12h1.5M18.5 12H20M6.3 6.3l1.1 1.1M16.6 16.6l1.1 1.1M6.3 17.7l1.1-1.1M16.6 7.4l1.1-1.1"/>'],
  stern: ['#8a5a44', '<path d="m11 5 1.7 4.8L17.5 11.5l-4.8 1.7L11 18l-1.7-4.8-4.8-1.7 4.8-1.7zM18 16v4M16 18h4"/>'],
  cash: ['#0b5d63', '<path d="M17 8.5V6H6a2 2 0 0 0 0 4M4 8v9a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1H6M16 14.5h.01"/>'],
  etf: ['#4f9499', '<path d="m4 16.5 5-5 3.5 3.5L20 7.5M15 7.5h5v5"/>'],
};
const COLORS = ['#0e7c7b', '#3b6fb6', '#7a55b3', '#b0507a', '#3f8250', '#5463c4', '#1f7fa6', '#8a5a44'];

export const iconTile = (id, name = '') => {
  if (Object.hasOwn(ICONS, id)) {
    const [color, paths] = ICONS[id];
    return `<span class="tile" style="--c:${color}" aria-hidden="true"><svg viewBox="0 0 24 24">${paths}</svg></span>`;
  }
  const color = COLORS[[...String(id)].reduce((t, c) => t + c.codePointAt(0), 0) % COLORS.length];
  const letter = ([...name.trim()][0] || '?').toLocaleUpperCase('de').replace(/[&<>"']/g, '?');
  return `<span class="tile" style="--c:${color}" aria-hidden="true">${letter}</span>`;
};
