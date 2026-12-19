// Startwerte für den allerersten Start (und nach „Alle Daten löschen“).
// Dieser Code ist öffentlich: Hier stehen absichtlich keine persönlichen Beträge oder Namen.
// Die echten Werte kommen über „Daten importieren“ oder die Einstellungen in die App.
const category = (id, name) => ({ id, name, monthly: 0, weekly: null, rates: [] });

export const startwerte = () => ({
  startMonth: '2027-01',
  income: [],
  tradeRepublic: {
    cashStart: 0, etfStart: 0, cashMonthly: 0, etfMonthly: 0,
    cashRates: [], etfRates: [], depot: null,
  },
  categories: [
    category('essen', 'Lebensmittel & Restaurants'),
    category('drogerie', 'Drogerie'),
    category('freizeit', 'Freizeit'),
    category('friseur', 'Friseur'),
    category('gesundheit', 'Gesundheit'),
  ],
  pots: [],
  contracts: [],
});
