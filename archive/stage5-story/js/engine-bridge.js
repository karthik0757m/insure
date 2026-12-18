/* ==========================================================================
   insure by saffron — engine bridge
   --------------------------------------------------------------------------
   Every number on the page comes through window.SaffronEngine. The page
   never does insurance maths itself (the same rule revo follows).

   Request/response shapes mirror revo's FastAPI exactly (../revo/backend/api.py):
     calculateNeeds  → POST /api/calculate-needs
     lifeTimeline    → POST /api/life-timeline
     quote           → POST /api/quote
     recommend       → POST /api/recommend

   MERGING REVO (the 5-minute version)
     1. Serve this folder from revo's FastAPI, or add CORSMiddleware there.
     2. Call   SaffronEngine.use('revo', { baseUrl: 'http://127.0.0.1:8011' })
        (or set <html data-saffron-engine="revo" data-saffron-api="…">).
     3. Search this file for "TODO: MERGE REVO LOGIC HERE" — three small
        extensions the mock adds that revo's API doesn't return yet.

   The mock re-implements revo's formulas in plain JS. Premiums use revo's
   own rate rows (regular pay, cover to about age 60) for Kesaro Term and
   Kesaro Return. Results carry source: 'mock' so the UI can say
   "illustrative". All products, riders and rates are from revo's fictional
   hackathon dataset.
   ========================================================================== */
(function (root) {
  'use strict';

  // ---------- reference data (from ../revo/data, fictional) ---------------

  const AS_OF_YEAR = 2026;
  const CHILD_INDEPENDENT_AT = 25;
  const HORIZON = 85;

  const DEFAULT_ASSUMPTIONS = {
    general_inflation_pct_pa: 5.5,
    education_inflation_pct_pa: 8.0,
    post_tax_return_on_payout_pct_pa: 7.0,
    default_income_growth_pct_pa: 6.0,
    retirement_age: 60,
    self_consumption_share_of_income_pct: 30,
    household_expense_share_of_deceased_pct: 25,
    child_dependency_end_age: 25,
    life_expectancy_age: 85,
    emergency_fund_months: 6,
    final_expenses_inr: 150000,
    homemaker_services_value_annual_inr: 300000,
    count_employer_group_cover: true,
    count_retirement_savings_as_available_assets: false,
    cover_rounding_inr: 500000,
    expense_horizon_years: 15,            // revo's own added default (needs.py EXTRA_DEFAULTS)
  };

  // Generated read-only from ../revo/data/premium_rates.csv + products.csv.
  // rates[`${gender}_${smoker}`][entryAge - firstAge] = rate per ₹1,000 cover, for terms[...].
  const PRODUCTS = /*RATES:BEGIN — regenerate: python tools/extract-revo-rates.py ../revo*/{"PRD-X4CBUF":{"name":"Saffron Kesaro Term","firstAge":18,"terms":[40,40,40,39,38,37,36,35,34,33,32,31,30,29,28,27,26,25,24,23,22,21,20,19,18,17,16,15,14,13,12,11,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10,10],"bands":[{"min_sa_inr":0,"max_sa_inr":4999999,"factor":1.1},{"min_sa_inr":5000000,"max_sa_inr":9999999,"factor":1.05},{"min_sa_inr":10000000,"max_sa_inr":null,"factor":1.0}],"min":2500000,"max":250000000,"step":100000,"modalMonthly":0.0875,"riders":["RDR-LUR23D","RDR-I0Q2E6","RDR-GRH8AS","RDR-XBHTE9","RDR-ZG7SVA"],"incomeMultiples":[{"min_age":18,"max_age":35,"max_multiple_of_annual_income":25},{"min_age":36,"max_age":45,"max_multiple_of_annual_income":20},{"min_age":46,"max_age":50,"max_multiple_of_annual_income":15},{"min_age":51,"max_age":55,"max_multiple_of_annual_income":12},{"min_age":56,"max_age":99,"max_multiple_of_annual_income":10}],"rates":{"male_non_smoker":[0.709,0.737,0.767,0.788,0.811,0.835,0.861,0.887,0.915,0.945,0.976,1.009,1.044,1.08,1.119,1.16,1.203,1.248,1.296,1.346,1.399,1.455,1.515,1.577,1.642,1.712,1.785,1.861,1.942,2.028,2.118,2.212,2.312,2.499,2.706,2.934,3.187,3.466,3.775,4.117,4.495,4.913,5.375,5.887,6.452,7.078,7.771,8.537],"male_smoker":[1.277,1.326,1.38,1.419,1.46,1.503,1.549,1.597,1.642,1.689,1.739,1.791,1.846,1.904,1.965,2.03,2.097,2.169,2.244,2.322,2.405,2.492,2.584,2.681,2.782,2.888,3.0,3.118,3.241,3.371,3.507,3.65,3.8,4.092,4.414,4.768,5.159,5.589,6.064,6.587,7.163,7.799,8.499,9.271,10.122,11.06,12.093,13.232],"female_non_smoker":[0.64,0.661,0.684,0.701,0.719,0.737,0.757,0.777,0.799,0.822,0.846,0.871,0.897,0.925,0.955,0.985,1.018,1.052,1.089,1.127,1.167,1.209,1.253,1.3,1.35,1.402,1.456,1.514,1.574,1.638,1.705,1.776,1.85,1.989,2.142,2.312,2.499,2.706,2.934,3.187,3.466,3.775,4.117,4.495,4.913,5.375,5.887,6.452],"female_smoker":[1.152,1.19,1.231,1.262,1.293,1.327,1.362,1.399,1.433,1.469,1.506,1.545,1.587,1.631,1.676,1.725,1.775,1.829,1.885,1.944,2.005,2.07,2.139,2.211,2.286,2.365,2.448,2.536,2.627,2.724,2.825,2.93,3.042,3.257,3.495,3.757,4.045,4.363,4.713,5.099,5.524,5.993,6.51,7.079,7.707,8.399,9.161,10.001]}},"PRD-VDIJSF":{"name":"Saffron Kesaro Return","firstAge":18,"terms":[40,40,40,39,38,37,36,35,34,33,32,31,30,29,28,27,26,25,24,23,22,21,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20,20],"bands":[{"min_sa_inr":0,"max_sa_inr":4999999,"factor":1.1},{"min_sa_inr":5000000,"max_sa_inr":9999999,"factor":1.05},{"min_sa_inr":10000000,"max_sa_inr":null,"factor":1.0}],"min":2500000,"max":50000000,"step":100000,"modalMonthly":0.0875,"riders":["RDR-LUR23D","RDR-GRH8AS","RDR-XBHTE9","RDR-ZG7SVA"],"incomeMultiples":[{"min_age":18,"max_age":35,"max_multiple_of_annual_income":25},{"min_age":36,"max_age":45,"max_multiple_of_annual_income":20},{"min_age":46,"max_age":50,"max_multiple_of_annual_income":15},{"min_age":51,"max_age":55,"max_multiple_of_annual_income":12},{"min_age":56,"max_age":99,"max_multiple_of_annual_income":10}],"rates":{"male_non_smoker":[1.241,1.289,1.342,1.395,1.452,1.512,1.578,1.648,1.723,1.804,1.891,1.986,2.088,2.198,2.318,2.448,2.591,2.746,2.916,3.102,3.308,3.535,3.786,4.05,4.341,4.662,5.016,5.407,5.838,6.315,6.841,7.423,8.065,8.774,9.557,10.423,11.378,12.433],"male_smoker":[2.234,2.321,2.415,2.511,2.613,2.722,2.84,2.966,3.09,3.224,3.369,3.524,3.692,3.874,4.071,4.285,4.517,4.771,5.048,5.351,5.685,6.053,6.46,6.885,7.352,7.867,8.433,9.056,9.743,10.499,11.331,12.248,13.257,14.368,15.591,16.937,18.418,20.049],"female_non_smoker":[1.12,1.157,1.197,1.24,1.286,1.335,1.387,1.443,1.504,1.568,1.638,1.713,1.794,1.882,1.977,2.08,2.193,2.315,2.449,2.596,2.758,2.936,3.134,3.33,3.547,3.786,4.05,4.341,4.662,5.016,5.407,5.838,6.315,6.841,7.423,8.065,8.774,9.557],"female_smoker":[2.016,2.082,2.155,2.232,2.315,2.403,2.497,2.598,2.697,2.804,2.918,3.041,3.174,3.317,3.473,3.641,3.824,4.023,4.24,4.479,4.74,5.028,5.347,5.662,6.008,6.389,6.809,7.271,7.779,8.339,8.955,9.633,10.38,11.203,12.108,13.105,14.203,15.411]}}}/*RATES:END*/;

  const PRODUCT_TYPE = { 'PRD-X4CBUF': 'Term Life', 'PRD-VDIJSF': 'Term Life' };
  const PRODUCT_ID = { term: 'PRD-X4CBUF', return: 'PRD-VDIJSF' };

  // From ../revo/data/riders.csv. rates by entry-age column 18–30, 31–40, 41–50, 51–60, 61–65.
  const RIDERS = {
    'RDR-LUR23D': { name: 'Accidental Death Benefit Rider', category: 'other', basis: 'per_1000_rider_sa',
      rates: [0.30, 0.30, 0.32, 0.35, 0.40], minEntry: 18, maxEntry: 65, maxCoverAge: 70,
      minSa: 100000, maxSa: 10000000, maxPctOfBase: 100, smoker: 1.0, groupCapPct: 30 },
    'RDR-I0Q2E6': { name: 'Accidental Total & Permanent Disability Rider', category: 'other', basis: 'per_1000_rider_sa',
      rates: [0.25, 0.25, 0.28, 0.32, null], minEntry: 18, maxEntry: 60, maxCoverAge: 70,
      minSa: 100000, maxSa: 10000000, maxPctOfBase: 100, smoker: 1.0, groupCapPct: 30 },
    'RDR-GRH8AS': { name: 'Critical Illness Rider', category: 'health', basis: 'per_1000_rider_sa',
      rates: [2.2, 3.6, 6.8, 12.0, null], minEntry: 18, maxEntry: 60, maxCoverAge: 70,
      minSa: 500000, maxSa: 5000000, maxPctOfBase: 100, smoker: 1.4, groupCapPct: 100 },
    'RDR-XBHTE9': { name: 'Waiver of Premium Rider', category: 'other', basis: 'pct_of_base_annual_premium',
      rates: [2.5, 4.0, 6.5, 10.0, null], minEntry: 18, maxEntry: 60, maxCoverAge: 70, smoker: 1.3, groupCapPct: 30 },
    'RDR-ZG7SVA': { name: 'Terminal Illness Benefit (built in)', category: 'built_in', basis: 'included_free',
      rates: [0, 0, 0, 0, 0], minEntry: 18, maxEntry: 65, maxCoverAge: 85 },
  };
  const RIDER_AGE_COLS = [[18, 30], [31, 40], [41, 50], [51, 60], [61, 65]];

  // revo's custom demo persona (backend/personas.py ARJUN), unchanged.
  const ARJUN = {
    profile_id: 'CUSTOM-ARJUN', full_name: 'Arjun (demo persona)', custom: true,
    age: 32, gender: 'male', city: 'Hyderabad', city_tier: 1, residency_status: 'resident',
    country_of_residence: 'India', marital_status: 'married',
    employment_type: 'salaried_private', occupation: 'Software engineer',
    annual_income_inr: 1800000, expected_income_growth_pct: 8.0,
    monthly_household_expenses_inr: 55000,
    dependents: { spouse: { age: 30, working: false, annual_income_inr: 0 }, children: [{ age: 2 }], parents: [] },
    liabilities: [{ loan_type: 'home', outstanding_principal_inr: 4500000, remaining_tenure_months: 216,
      interest_rate_pct: 8.5, emi_inr: 40500 }],
    existing_life_cover: { employer_group_inr: 3000000, individual_inr: 0 },
    savings_and_investments: { liquid_savings_inr: 300000, market_investments_inr: 400000, retirement_savings_inr: 600000 },
    goals: [{ goal_id: 'ARJ-1', goal_type: 'child_education', beneficiary: 'child_1',
      target_amount_today_inr: 2500000, target_year: 2042, priority: 'high' }],
    health: { smoker_status: 'non_smoker', bmi: 24.0, conditions: [] },
    preferences: { risk_appetite: 'medium', monthly_premium_budget_inr: 2500, preferred_policy_term_years: null,
      preferred_language: 'Telugu' },
    profile_date: '2026-10-01',
  };

  // ---------- small helpers ------------------------------------------------

  class EngineError extends Error {
    constructor(message, status) { super(message); this.name = 'EngineError'; this.status = status || 422; }
  }

  const clone = o => JSON.parse(JSON.stringify(o));
  const pct = x => x / 100;
  const halfUp = x => Math.floor(x + 0.5 + 1e-9);          // revo: Decimal ROUND_HALF_UP on positive money
  const roundUp = (x, step) => (x > 0 ? Math.ceil(x / step - 1e-9) * step : 0);

  /** Indian digit grouping: 11000000 → "1,10,00,000" (same as revo pricing.inr). */
  function inr(n) {
    const s = String(Math.round(Math.abs(n)));
    let head = s.slice(0, -3), tail = s.slice(-3);
    while (head.length > 2) { tail = head.slice(-2) + ',' + tail; head = head.slice(0, -2); }
    return (n < 0 ? '-' : '') + (head ? head + ',' + tail : tail);
  }

  function assumptions(over) {
    const a = { ...DEFAULT_ASSUMPTIONS };
    for (const [k, v] of Object.entries(over || {})) if (k in a && v != null) a[k] = v;
    return a;
  }

  function pvGrowing(first, growth, discount, years) {
    let total = 0;
    for (let t = 0; t < years; t++) total += first * Math.pow(1 + growth, t) / Math.pow(1 + discount, t);
    return total;
  }

  const smokerOf = p => ((p.health || {}).smoker_status === 'smoker' ? 'smoker' : 'non_smoker');
  const incomeOf = p => p.annual_income_inr || 0;

  // ---------- mock engine: needs (revo backend/needs.py) ------------------

  function goalItem(g, a) {
    const yrs = Math.max(g.target_year - AS_OF_YEAR, 0);
    const infl = pct(g.goal_type === 'child_education' ? a.education_inflation_pct_pa : a.general_inflation_pct_pa);
    const future = g.target_amount_today_inr * Math.pow(1 + infl, yrs);
    const today = future / Math.pow(1 + pct(a.post_tax_return_on_payout_pct_pa), yrs);
    const label = g.goal_type.replace(/_/g, ' ');
    return { label: `${label[0].toUpperCase()}${label.slice(1)} (${g.beneficiary.replace('_', ' ')}, ${g.target_year})`,
      amount: Math.round(today), kind: 'goal',
      detail: `₹${inr(g.target_amount_today_inr)} today grows to ₹${inr(Math.round(future))} by ${g.target_year}; setting aside ₹${inr(Math.round(today))} now covers it.` };
  }

  function netNeeds(person, a, includeRetirement) {
    const needs = [], offsets = [], notes = [];
    for (const l of person.liabilities || []) {
      if (l.outstanding_principal_inr) needs.push({ label: `${l.loan_type[0].toUpperCase()}${l.loan_type.slice(1)} loan`,
        amount: l.outstanding_principal_inr, kind: 'loan', detail: "Paid off in full so the family isn't left with EMIs." });
    }
    const monthly = person.monthly_household_expenses_inr || 0;
    const yearly = monthly * 12 * (1 - pct(a.household_expense_share_of_deceased_pct));
    const living = pvGrowing(yearly, pct(a.general_inflation_pct_pa), pct(a.post_tax_return_on_payout_pct_pa), a.expense_horizon_years);
    if (living) needs.push({ label: `Family living costs for ${a.expense_horizon_years} years`, amount: Math.round(living), kind: 'living',
      detail: `₹${inr(monthly)}/month less the ${a.household_expense_share_of_deceased_pct}% that stops, rising ${a.general_inflation_pct_pa}% a year.` });
    for (const g of person.goals || []) {
      if (g.goal_type === 'retirement') { notes.push("Your own retirement goal isn't counted: life cover replaces income for the family, not your pension."); continue; }
      needs.push(goalItem(g, a));
    }
    const emerg = monthly * a.emergency_fund_months;
    if (emerg) needs.push({ label: `Emergency fund (${a.emergency_fund_months} months)`, amount: Math.round(emerg), kind: 'buffer',
      detail: 'A cushion for the first difficult months.' });
    needs.push({ label: 'Final expenses', amount: a.final_expenses_inr, kind: 'buffer', detail: 'Funeral, legal and paperwork costs.' });
    const sav = person.savings_and_investments || {};
    if (sav.liquid_savings_inr) offsets.push({ label: 'Bank savings & FDs', amount: sav.liquid_savings_inr, kind: 'asset' });
    if (sav.market_investments_inr) offsets.push({ label: 'Mutual funds & shares', amount: sav.market_investments_inr, kind: 'asset' });
    if (includeRetirement && sav.retirement_savings_inr) offsets.push({ label: 'Retirement savings (EPF/PPF/NPS)', amount: sav.retirement_savings_inr, kind: 'asset' });
    const gross = needs.reduce((s, n) => s + n.amount, 0);
    const assets = offsets.reduce((s, o) => s + o.amount, 0);
    return { needs, offsets, notes, recommended: Math.max(gross - assets, 0) };
  }

  function humanLifeValue(person, a) {
    const years = Math.max(a.retirement_age - person.age, 0);
    const inc = incomeOf(person);
    const base = inc === 0 ? a.homemaker_services_value_annual_inr : inc * (1 - pct(a.self_consumption_share_of_income_pct));
    const hlv = pvGrowing(base, pct(a.default_income_growth_pct_pa), pct(a.post_tax_return_on_payout_pct_pa), years);
    return { needs: [{ label: `${inc === 0 ? 'Value of your work at home' : 'Income your family would lose'} until age ${a.retirement_age}`,
      amount: Math.round(hlv), kind: 'income' }], offsets: [], notes: [], recommended: Math.round(hlv) };
  }

  function mockCalculateNeeds({ person, method = 'net_needs', assumptions: over = {}, count_employer = null, include_retirement = null }) {
    const a = assumptions(over);
    const countEmployer = count_employer == null ? a.count_employer_group_cover : count_employer;
    const inclRet = include_retirement == null ? a.count_retirement_savings_as_available_assets : include_retirement;
    const r = method === 'hlv' ? humanLifeValue(person, a) : netNeeds(person, a, inclRet);
    const cover = person.existing_life_cover || {};
    const existing = [{ label: 'Your own policies', amount: cover.individual_inr || 0 }];
    if (countEmployer) existing.push({ label: 'Employer group cover', amount: cover.employer_group_inr || 0 });
    else if (cover.employer_group_inr) r.notes.push("Employer cover isn't counted: it usually ends when you change jobs.");
    const existingTotal = existing.reduce((s, e) => s + e.amount, 0);
    const gap = roundUp(Math.max(r.recommended - existingTotal, 0), a.cover_rounding_inr);
    return {
      method, needs: r.needs, offsets: r.offsets, existing,
      gross_need: r.needs.reduce((s, n) => s + n.amount, 0), assets: r.offsets.reduce((s, o) => s + o.amount, 0),
      recommended_cover: r.recommended, existing_cover: existingTotal, gap, well_covered: gap === 0,
      notes: r.notes, assumptions: a, toggles: { count_employer: countEmployer, include_retirement: inclRet },
      source: 'mock',
    };
  }

  // ---------- mock engine: life timeline (revo backend/life_timeline.py) --

  function loanBalance(loan, months) {
    const n = loan.remaining_tenure_months || 0, p = loan.outstanding_principal_inr || 0;
    if (months >= n || p <= 0) return 0;
    const r = (loan.interest_rate_pct || 0) / 1200;
    if (r === 0) return Math.round(p * (1 - months / n));
    const emi = loan.emi_inr || p * r / (1 - Math.pow(1 + r, -n));
    return Math.max(0, Math.round(p * Math.pow(1 + r, months) - emi * (Math.pow(1 + r, months) - 1) / r));
  }

  const GOAL_NAMES = { child_education: 'higher education', child_marriage: 'wedding', retirement: 'retirement fund',
    home_purchase: 'home purchase', wealth_creation: 'wealth goal' };

  function mockLifeTimeline({ person, basket = [], assumptions: over = {} }) {
    const a = assumptions(over);
    const age = person.age, retire = a.retirement_age;
    const end = Math.max(HORIZON, age + 1);
    const dep = person.dependents || {};
    const spouse = dep.spouse, kids = dep.children || [], parents = dep.parents || [];
    const loans = person.liabilities || [];
    const goals = [...(person.goals || [])].sort((x, y) => x.target_year - y.target_year);
    const goalAge = g => age + g.target_year - AS_OF_YEAR;

    const ex = person.existing_life_cover || {};
    const covers = [];
    if (ex.employer_group_inr) covers.push(['Employer group cover', ex.employer_group_inr, retire - 1, 'existing']);
    if (ex.individual_inr) covers.push(['Your existing policy', ex.individual_inr, retire - 1, 'existing']);
    for (const b of basket) covers.push([b.product_name, b.sum_assured, age + b.policy_term - 1, b.product_type || '']);

    // TODO: MERGE REVO LOGIC HERE — `need` is a mock-only extension: revo's snapshots have no
    // per-age need yet. Add it to life_timeline.py (same formula as below) or the chart hides that line.
    const monthly = person.monthly_household_expenses_inr || 0;
    const living = pvGrowing(monthly * 12 * (1 - pct(a.household_expense_share_of_deceased_pct)),
      pct(a.general_inflation_pct_pa), pct(a.post_tax_return_on_payout_pct_pa), a.expense_horizon_years);
    const sav = person.savings_and_investments || {};
    const assets = (sav.liquid_savings_inr || 0) + (sav.market_investments_inr || 0);
    const depAt = yrs => (spouse && age + yrs < HORIZON ? 1 : 0)
      + kids.filter(c => c.age + yrs < CHILD_INDEPENDENT_AT).length
      + parents.filter(p => p.age != null && p.age + yrs < HORIZON).length;
    const dep0 = Math.max(1, depAt(0));

    function snapshot(x) {
      const yrs = x - age;
      const live = covers.filter(c => x <= c[2]);
      const liabilities = loans.reduce((s, l) => s + loanBalance(l, yrs * 12), 0);
      const dependents = depAt(yrs);
      const goalsLeft = goals.filter(g => goalAge(g) > x && g.goal_type !== 'retirement').reduce((s, g) => {
        const left = g.target_year - (AS_OF_YEAR + yrs);
        const infl = pct(g.goal_type === 'child_education' ? a.education_inflation_pct_pa : a.general_inflation_pct_pa);
        return s + g.target_amount_today_inr * Math.pow((1 + infl) / (1 + pct(a.post_tax_return_on_payout_pct_pa)), left);
      }, 0);
      const earning = x < retire;
      const need = Math.max(0, Math.round(liabilities + goalsLeft + a.final_expenses_inr - assets
        + (earning && dependents ? living * dependents / dep0 + monthly * a.emergency_fund_months : 0)));
      return {
        age: x, year: AS_OF_YEAR + yrs, liabilities, dependents,
        goals_funded: goals.filter(g => goalAge(g) <= x).reduce((s, g) => s + g.target_amount_today_inr, 0),
        cover: live.reduce((s, c) => s + c[1], 0),
        covers: live.map(c => ({ label: c[0], amount: c[1], kind: c[3] })),
        need,
      };
    }

    const ms = [{ age, kind: 'today', title: 'Today', detail: "Your policy starts and the family's protection gap is closed from day one." }];
    for (const l of loans) {
      const n = l.remaining_tenure_months || 0;
      if (n > 0 && age + Math.ceil(n / 12) <= end) ms.push({ age: age + Math.ceil(n / 12), kind: 'loan',
        title: `${l.loan_type[0].toUpperCase()}${l.loan_type.slice(1)} loan paid off`,
        detail: `₹${inr(l.outstanding_principal_inr)} of debt is cleared; the family no longer needs cover for it.` });
    }
    kids.forEach((c, i) => {
      const at = age + CHILD_INDEPENDENT_AT - c.age;
      if (age < at && at <= end) ms.push({ age: at, kind: 'child', title: `Child ${i + 1} turns ${CHILD_INDEPENDENT_AT}`,
        detail: 'Usually financially independent from here, so one fewer dependent to support.' });
    });
    for (const g of goals) {
      const at = goalAge(g);
      if (age <= at && at <= end) {
        const who = g.beneficiary || '';
        const whose = who.startsWith('child_') ? `Child ${who.split('_')[1]}'s ` : '';
        // mock-only: the story's Business pin rides on wealth_creation (see buildPerson); name it plainly
        const t = g.goal_id === 'SAF-BIZ' ? 'Business seed fund' : `${whose}${GOAL_NAMES[g.goal_type] || g.goal_type.replace(/_/g, ' ')}`.trim();
        ms.push({ age: at, kind: 'goal', title: t[0].toUpperCase() + t.slice(1),
          detail: `Target of ₹${inr(g.target_amount_today_inr)} in today's money, due in ${g.target_year}.` });
      }
    }
    if (age < retire && retire <= end) {
      const ending = covers.filter(c => c[2] < retire && (c[3] === 'Term Life' || c[3] === 'existing')).map(c => c[0]);
      const lasting = covers.filter(c => c[2] >= retire).map(c => c[0]);
      ms.push({ age: retire, kind: 'retire', title: 'Retirement', detail: 'Active income stops. '
        + (ending.length ? `Ending around now: ${ending.join(', ')}. ` : '')
        + (lasting.length ? `Still running: ${lasting.join(', ')}.` : 'No life cover runs past this age.') });
    }
    if (age < HORIZON && HORIZON <= end) ms.push({ age: HORIZON, kind: 'horizon', title: 'Life expectancy',
      detail: 'The support horizon for your spouse and dependents is reached.' });
    ms.sort((p, q) => p.age - q.age || (p.kind !== 'today') - (q.kind !== 'today'));
    const snapshots = [];
    for (let x = age; x <= end; x++) snapshots.push(snapshot(x));
    return { start: age, end, milestones: ms, snapshots, source: 'mock' };
  }

  // ---------- mock engine: quote (revo backend/pricing.py) ----------------

  function bandFactor(p, sa) {
    const b = p.bands.find(b => b.min_sa_inr <= sa && (b.max_sa_inr == null || sa <= b.max_sa_inr));
    if (!b) throw new EngineError(`₹${inr(sa)} is outside every cover band of ${p.name}.`);
    return b.factor;
  }

  function riderRate(rd, age) {
    const i = RIDER_AGE_COLS.findIndex(([lo, hi]) => lo <= age && age <= hi);
    return i < 0 ? null : rd.rates[i];
  }

  function mockQuote({ person, product_id, sum_assured, term, option = 'regular', mode = 'monthly', riders = [] }) {
    const p = PRODUCTS[product_id];
    if (!p) throw new EngineError('Unknown product', 404);
    // TODO: MERGE REVO LOGIC HERE — the mock only carries regular pay, monthly mode, and one term per
    // entry age (cover to about 60). revo's /api/quote prices every option, mode and term in its rate table.
    if (option !== 'regular' || mode !== 'monthly') throw new EngineError('The demo engine prices regular monthly payments only.');
    const age = person.age, smoker = smokerOf(person);
    const idx = age - p.firstAge;
    if (idx < 0 || idx >= p.terms.length) throw new EngineError(`${p.name} is for entry ages ${p.firstAge}–${p.firstAge + p.terms.length - 1}.`);
    if (term !== p.terms[idx]) throw new EngineError(`The demo engine prices ${p.name} at a ${p.terms[idx]}-year term for age ${age}.`);
    const sa = sum_assured;
    if (sa < p.min || sa > p.max) throw new EngineError(`${p.name} offers cover from ₹${inr(p.min)} to ₹${inr(p.max)}.`);
    if (sa % p.step) throw new EngineError(`Cover must be in steps of ₹${inr(p.step)}.`);
    const rate = p.rates[`${person.gender}_${smoker}`][idx];
    const band = bandFactor(p, sa);
    const baseAnnual = rate * sa / 1000 * band;
    const factor = p.modalMonthly;
    const ppt = term;

    const groups = {};
    const riderRows = riders.map(r => {
      const rd = RIDERS[r.rider_id];
      if (!rd || !p.riders.includes(r.rider_id)) throw new EngineError(`${rd ? rd.name : r.rider_id} is not available on ${p.name}.`);
      if (age < rd.minEntry || age > rd.maxEntry) throw new EngineError(`${rd.name} is for entry ages ${rd.minEntry}–${rd.maxEntry}.`);
      const rr = riderRate(rd, age);
      if (rr == null) throw new EngineError(`${rd.name} is not offered at age ${age}.`);
      let riderSa = r.sa || 0, annual;
      if (rd.basis === 'per_1000_rider_sa') {
        const cap = Math.min(rd.maxSa, Math.floor(sa * rd.maxPctOfBase / 100));
        if (riderSa < rd.minSa || riderSa > cap) throw new EngineError(`${rd.name}: cover must be between ₹${inr(rd.minSa)} and ₹${inr(cap)}.`);
        annual = rr * riderSa / 1000;
      } else if (rd.basis === 'pct_of_base_annual_premium') {
        if (age + ppt > 70) throw new EngineError(`${rd.name} needs premiums to end by age 70 (you'd pay until ${age + ppt}).`);
        annual = rr / 100 * baseAnnual; riderSa = 0;
      } else annual = 0;
      if (smoker === 'smoker') annual *= rd.smoker || 1;
      if (rd.category !== 'built_in') {
        groups[rd.category] = groups[rd.category] || [0, rd.groupCapPct];
        groups[rd.category][0] += annual;
      }
      return { rider_id: r.rider_id, rider_name: rd.name, category: rd.category, sa: riderSa,
        annual_premium: halfUp(annual), instalment: halfUp(annual * factor) };
    });
    for (const [cat, [total, capPct]] of Object.entries(groups)) {
      if (total > baseAnnual * capPct / 100) throw new EngineError(`Riders in the '${cat}' group would cost more than ${capPct}% of the base premium.`);
    }
    const baseInst = halfUp(baseAnnual * factor);
    const total = baseInst + riderRows.reduce((s, r) => s + r.instalment, 0);
    const multiples = p.incomeMultiples.find(m => m.min_age <= age && age <= m.max_age);
    const room = multiples ? incomeOf(person) * multiples.max_multiple_of_annual_income : p.max;
    return {
      product_id, product_name: p.name, product_type: PRODUCT_TYPE[product_id],
      sum_assured: sa, policy_term: term, premium_paying_term: ppt, option, mode,
      rate_per_1000: String(rate), band_factor: String(band),
      base_annual_premium: halfUp(baseAnnual), base_instalment: baseInst,
      riders: riderRows, total_instalment: total, annualised_total: total * 12,
      band_alerts: [], min_sa: p.min, step: p.step,
      max_sa: Math.max(Math.floor(Math.min(p.max, room) / p.step) * p.step, p.min),
      source: 'mock',
    };
  }

  // ---------- mock engine: recommend (simplified revo backend/recommend.py)

  function mockRecommend({ person, gap, mode = 'monthly', product_id = PRODUCT_ID.term }) {
    // TODO: MERGE REVO LOGIC HERE — revo picks the basket itself (eligibility, budget, child/savings plans,
    // combo split). The mock sizes one protection plan to the gap; `product_id` is a demo-only extra.
    if (!gap) return { basket: [], eligible: [], rejected: [], notes: ["You're already well covered."], source: 'mock' };
    const p = PRODUCTS[product_id];
    const idx = person.age - p.firstAge;
    if (idx < 0 || idx >= p.terms.length) {
      return { basket: [], eligible: [], rejected: [{ product_id, reason: `${p.name} is for entry ages ${p.firstAge}–${p.firstAge + p.terms.length - 1}.` }], notes: [], source: 'mock' };
    }
    const multiples = p.incomeMultiples.find(m => m.min_age <= person.age && person.age <= m.max_age);
    const cap = Math.min(p.max, multiples ? incomeOf(person) * multiples.max_multiple_of_annual_income : p.max);
    const notes = [];
    let sa = Math.ceil(gap / p.step) * p.step;
    if (sa < p.min) { notes.push(`Cover starts at ₹${inr(p.min)} on ${p.name}, a little above your gap.`); sa = p.min; }
    if (sa > cap) { notes.push(`Cover is limited to ${multiples.max_multiple_of_annual_income}× your income at your age.`); sa = Math.floor(cap / p.step) * p.step; }
    if (sa < p.min) return { basket: [], eligible: [], rejected: [{ product_id, reason: 'Your income is too low for the minimum cover.' }], notes, source: 'mock' };
    return { basket: [{ product_id, product_name: p.name, product_type: PRODUCT_TYPE[product_id], sum_assured: sa,
      policy_term: p.terms[idx], option: 'regular', mode }], eligible: [product_id], rejected: [], notes, source: 'mock' };
  }

  // ---------- engines ------------------------------------------------------

  const MockEngine = {
    name: 'mock',
    calculateNeeds: async req => mockCalculateNeeds(req),
    lifeTimeline: async req => mockLifeTimeline(req),
    quote: async req => mockQuote(req),
    recommend: async req => mockRecommend(req),
  };

  function RevoEngine(baseUrl = '') {
    async function post(path, body) {
      const res = await fetch(baseUrl.replace(/\/$/, '') + path, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      if (!res.ok) {
        const e = await res.json().catch(() => ({}));
        throw new EngineError(typeof e.detail === 'string' ? e.detail : res.statusText, res.status);
      }
      return { ...(await res.json()), source: 'revo' };
    }
    return {
      name: 'revo',
      calculateNeeds: req => post('/api/calculate-needs', req),
      lifeTimeline: req => post('/api/life-timeline', req),
      quote: req => post('/api/quote', req),
      // TODO: MERGE REVO LOGIC HERE — revo's /api/recommend ignores product_id and returns its own basket;
      // the hero keeps the visitor's plan choice by quoting that product directly (see protection()).
      recommend: req => post('/api/recommend', req),
    };
  }

  let engine = MockEngine;

  // ---------- UI-facing composition ----------------------------------------

  /**
   * Shape a revo Person from the hero's three controls, starting from revo's Arjun.
   * At Arjun's own values (32, ₹18 L, 2 dependents) this returns Arjun unchanged,
   * so the numbers match revo's published benchmarks.
   * TODO: MERGE REVO LOGIC HERE — in revo the Life Story step collects a full Person;
   * pass that object straight into protection({ person }) instead of using this.
   */
  // ---- the story's household + life milestones --------------------------
  // household  { partner: bool, kids: 0–2, parents: bool }            (who relies on you)
  // milestones { home, university, business: { on: bool, age } }      (ages are *your* age when it happens)
  //   home       → the home loan in person.liabilities (age = when it is paid off)
  //   university → child_education goals (age = when your eldest starts university; needs kids)
  //   business   → a wealth_creation goal (seed money for a business)
  // The old `dependents` count (0–4) still works and maps onto a household.
  const ARJUN_LOAN_MONTHS = ARJUN.liabilities[0].remaining_tenure_months;   // 216
  const BUSINESS_GOAL_TODAY = 2000000;

  function householdFrom(dependents) {
    // 0 = just you · 1 = spouse · 2 = + child (2) · 3 = + child (6) · 4 = + a parent
    return { partner: dependents >= 1, kids: dependents >= 3 ? 2 : dependents >= 2 ? 1 : 0, parents: dependents >= 4 };
  }
  const countHousehold = h => (h.partner ? 1 : 0) + (h.kids || 0) + (h.parents ? 1 : 0);

  /** Fill in a household + milestones from whatever was given (missing parts take the sample family's values). */
  function shape({ age = ARJUN.age, dependents = 2, household, milestones = {} } = {}) {
    const h = household ? { partner: !!household.partner, kids: Math.max(0, Math.min(2, household.kids | 0)), parents: !!household.parents }
      : householdFrom(dependents);
    const clampAge = (x, lo, hi) => Math.max(lo, Math.min(hi, Math.round(x)));
    const eldestDefault = h.kids >= 2 ? 6 : 2;
    const m = {
      home: { on: true, age: age + Math.ceil(Math.min(ARJUN_LOAN_MONTHS, (65 - age) * 12) / 12), ...milestones.home },
      university: { on: true, age: age + 18 - eldestDefault, ...milestones.university },
      business: { on: false, age: Math.min(age + 10, 60), ...milestones.business },
    };
    m.home.age = clampAge(m.home.age, age + 1, 65);
    m.university.age = clampAge(m.university.age, age + 1, age + 18);
    m.business.age = clampAge(m.business.age, age + 1, 60);
    return { household: h, milestones: m, dependents: countHousehold(h) };
  }

  function buildPerson({ age = ARJUN.age, income = ARJUN.annual_income_inr, dependents = 2, household, milestones } = {}) {
    const custom = !!(household || milestones);
    const s = shape({ age, dependents, household, milestones });
    const h = s.household, m = s.milestones, n = s.dependents;
    const p = clone(ARJUN);
    const k = income / ARJUN.annual_income_inr;
    const step = (x, st) => Math.round(x / st) * st;
    p.profile_id = 'SAFFRON-HERO';
    p.full_name = 'Your sandbox profile';
    p.age = age;
    p.annual_income_inr = income;
    // household spending: Arjun spends 55k on 18 L with 2 dependents; ~5% of income per extra dependent
    p.monthly_household_expenses_inr = step(ARJUN.monthly_household_expenses_inr * k * (1 + 0.14 * (n - 2)), 500);
    const loan = p.liabilities[0];
    loan.outstanding_principal_inr = step(loan.outstanding_principal_inr * k, 10000);
    loan.remaining_tenure_months = custom ? Math.max(12, (m.home.age - age) * 12)
      : Math.max(12, Math.min(loan.remaining_tenure_months, (65 - age) * 12));
    const r = loan.interest_rate_pct / 1200, months = loan.remaining_tenure_months;
    loan.emi_inr = k === 1 && months === ARJUN_LOAN_MONTHS ? ARJUN.liabilities[0].emi_inr
      : Math.round(loan.outstanding_principal_inr * r / (1 - Math.pow(1 + r, -months)));
    if (!m.home.on) p.liabilities = [];
    p.existing_life_cover.employer_group_inr = step(ARJUN.existing_life_cover.employer_group_inr * k, 100000);
    for (const key of Object.keys(p.savings_and_investments)) p.savings_and_investments[key] = step(p.savings_and_investments[key] * k, 10000);

    // children: the eldest starts university (18) at m.university.age; a second child is 4 years younger
    const eldest = custom ? Math.max(0, Math.min(17, 18 - (m.university.age - age))) : (h.kids >= 2 ? 6 : 2);
    const kids = [];
    if (h.kids >= 1) kids.push({ age: custom ? eldest : 2 });
    if (h.kids >= 2) kids.push({ age: custom ? Math.max(0, eldest - 4) : 6 });
    p.dependents = {
      spouse: h.partner ? { age: Math.max(18, age - 2), working: false, annual_income_inr: 0 } : null,
      children: kids,
      parents: h.parents ? [{ age: Math.min(84, age + 30) }] : [],
    };
    p.marital_status = h.partner ? 'married' : 'single';
    p.goals = m.university.on ? kids.map((c, i) => ({ goal_id: `ARJ-${i + 1}`, goal_type: 'child_education',
      beneficiary: `child_${i + 1}`, target_amount_today_inr: 2500000, target_year: AS_OF_YEAR + 18 - c.age, priority: 'high' })) : [];
    if (m.business.on) {
      // TODO: MERGE REVO LOGIC HERE — revo has no "business" goal type; this rides on wealth_creation.
      // If revo adds one (e.g. business_seed), change goal_type here and its label in GOAL_NAMES.
      p.goals.push({ goal_id: 'SAF-BIZ', goal_type: 'wealth_creation', beneficiary: 'self',
        target_amount_today_inr: step(BUSINESS_GOAL_TODAY * Math.max(0.5, k), 100000),
        target_year: AS_OF_YEAR + (m.business.age - age), priority: 'medium' });
    }
    return p;
  }

  const RIDER_DEFAULT_SA = { 'RDR-LUR23D': 5000000, 'RDR-I0Q2E6': 5000000, 'RDR-GRH8AS': 2500000 };

  /** Rider cover the sandbox asks for: a sensible amount within the rider's own limits. */
  function riderRequest(id, baseSa) {
    const rd = RIDERS[id];
    if (rd.basis !== 'per_1000_rider_sa') return { rider_id: id, sa: 0 };
    const sa = Math.min(RIDER_DEFAULT_SA[id], rd.maxSa, Math.floor(baseSa * rd.maxPctOfBase / 100));
    return { rider_id: id, sa: Math.max(rd.minSa, Math.floor(sa / 100000) * 100000) };
  }

  /**
   * Everything the hero needs for one state of its controls.
   * state: { age, income, dependents, plan: 'return'|'term', riders: [rider ids], person? }
   */
  async function protection(state) {
    const person = state.person || buildPerson(state);
    const story = shape(state);
    const notes = [];
    const needs = await engine.calculateNeeds({ person, method: 'net_needs' });

    let productId = PRODUCT_ID[state.plan] || PRODUCT_ID.return;
    const maxEntry = p => PRODUCTS[p].firstAge + PRODUCTS[p].terms.length - 1;
    if (person.age > maxEntry(productId)) {
      notes.push(`${PRODUCTS[productId].name} is for entry ages up to ${maxEntry(productId)}, so this shows pure term cover.`);
      productId = PRODUCT_ID.term;
    }

    const rec = await mockRecommend({ person, gap: needs.gap, mode: 'monthly', product_id: productId });
    notes.push(...rec.notes);
    const plan = rec.basket[0] || null;

    let quote = null, riderError = null;
    if (plan) {
      const product = PRODUCTS[productId];
      const wanted = (state.riders || []).filter(id => product.riders.includes(id));
      const req = { person, product_id: productId, sum_assured: plan.sum_assured, term: plan.policy_term,
        option: 'regular', mode: 'monthly', riders: wanted.map(id => riderRequest(id, plan.sum_assured)) };
      try { quote = await engine.quote(req); }
      catch (e) {
        if (!(e instanceof EngineError) || !wanted.length) throw e;
        riderError = e.message;                         // revo refuses the rider mix → price the plan alone
        quote = await engine.quote({ ...req, riders: [] });
      }
      // built-in terminal illness benefit is always part of the plan
      if (product.riders.includes('RDR-ZG7SVA') && !quote.riders.some(r => r.rider_id === 'RDR-ZG7SVA')) {
        quote.riders.push({ rider_id: 'RDR-ZG7SVA', rider_name: RIDERS['RDR-ZG7SVA'].name, category: 'built_in', sa: 0, annual_premium: 0, instalment: 0 });
      }
    }

    const basket = plan ? [{ product_name: plan.product_name, product_type: plan.product_type, sum_assured: plan.sum_assured, policy_term: plan.policy_term }] : [];
    const timeline = await engine.lifeTimeline({ person, basket });

    // TODO: MERGE REVO LOGIC HERE — revo's life_timeline doesn't emit Kesaro Return's maturity refund yet.
    // The product pays back 100% of base premiums paid (with modal loading, without riders) at the end of
    // the term: add that milestone in life_timeline.py and drop this block.
    if (quote && productId === PRODUCT_ID.return) {
      const at = person.age + quote.policy_term;
      const refund = quote.base_instalment * 12 * quote.policy_term;
      timeline.milestones.push({ age: at, kind: 'exit', title: 'Zero-cost exit: premiums back',
        detail: `Kesaro Return refunds the ₹${inr(refund)} of base premiums you paid, so the cover cost you nothing if you outlive it.`,
        amount: refund });
      timeline.milestones.sort((p, q) => p.age - q.age);
    }

    // rider cover layers for the chart: each rider runs for the premium-paying term, ending by its max cover age
    const riderLayers = quote ? quote.riders.filter(r => r.category !== 'built_in').map(r => ({
      rider_id: r.rider_id, name: r.rider_name, amount: r.sa, instalment: r.instalment,
      from: person.age, to: Math.min(person.age + quote.premium_paying_term - 1, RIDERS[r.rider_id].maxCoverAge - 1),
    })) : [];

    return { person, needs, plan, quote, timeline, riderLayers, notes, riderError, story, source: engine.name };
  }

  const SaffronEngine = {
    version: '2.0.0',
    get source() { return engine.name; },
    /** Switch engines: use('mock') or use('revo', { baseUrl }) */
    use(name, opts = {}) { engine = name === 'revo' ? RevoEngine(opts.baseUrl || '') : MockEngine; return this; },
    calculateNeeds: req => engine.calculateNeeds(req),
    lifeTimeline: req => engine.lifeTimeline(req),
    quote: req => engine.quote(req),
    recommend: req => engine.recommend(req),
    protection, buildPerson, riderRequest, shape, householdFrom,
    riders: () => clone(RIDERS),
    products: () => Object.fromEntries(Object.entries(PRODUCTS).map(([id, p]) => [id, { name: p.name, riders: p.riders,
      min: p.min, max: p.max, firstAge: p.firstAge, lastAge: p.firstAge + p.terms.length - 1 }])),
    PRODUCT_ID, ARJUN: clone(ARJUN), EngineError, inr,
  };

  root.SaffronEngine = SaffronEngine;
})(typeof window !== 'undefined' ? window : globalThis);

/* ==========================================================================
   data-saffron-* binder (browser only)
   --------------------------------------------------------------------------
   Inputs   data-saffron-input="age|income|dependents|plan"   (range / radio / select)
            data-saffron-step="dependents|kids" data-saffron-delta="±1"   (stepper buttons)
            data-saffron-household="partner|kids|parents"   toggle buttons (who relies on you)
            data-saffron-goal="home|university|business"    toggle buttons (life milestones)
            data-saffron-goal-age="home|university|business" range inputs (your age when it happens)
            data-saffron-rider="RDR-…"     toggle buttons; every element with the same id stays in sync
            data-saffron-scrub             the age scrubber (reads precomputed snapshots, no engine call)
   Outputs  data-saffron-output="gap|cover|premium|term|plan|refund|refund-age|need|income|age|dependents-label|
                                  household-label|household-bank|goal-age-home|goal-age-university|goal-age-business"
            data-saffron-at="age|year|cover|liabilities|dependents|goals_funded|need"   (values at the scrubbed age)
            data-saffron-rider-price="RDR-…"   (+₹/month for that rider on the current plan)
            data-saffron-format="inr|inr-short|int|month"   (how a number is written)
            data-saffron-milestone            (card filled with the milestone at / after the scrubbed age)
            data-saffron-notes, data-saffron-source
   Events   document 'saffron:update' {detail: view}   ·   'saffron:scrub' {detail: {age, snapshot}}
   ========================================================================== */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  const E = window.SaffronEngine;

  const INCOME_STEPS = [300000, 400000, 500000, 600000, 700000, 800000, 900000, 1000000, 1200000, 1400000,
    1600000, 1800000, 2000000, 2200000, 2500000, 2800000, 3000000, 3500000, 4000000, 4500000, 5000000,
    6000000, 7000000, 8000000, 9000000, 10000000];
  const FAMILY = ['Just you', 'You and your spouse', 'Spouse and a child', 'Spouse and two children', 'Spouse, two children and a parent'];

  const FORMAT = {
    inr: n => '₹' + E.inr(n),
    'inr-short': n => {
      const a = Math.abs(n);
      if (a >= 1e7) return `₹${parseFloat((n / 1e7).toFixed(2))} Cr`;
      if (a >= 1e5) return `₹${parseFloat((n / 1e5).toFixed(1))} L`;
      return '₹' + E.inr(n);
    },
    int: n => String(Math.round(n)),
    month: n => '₹' + E.inr(n) + '/mo',
  };

  const start = E.shape({ age: E.ARJUN.age, dependents: 2 });
  const state = {
    age: E.ARJUN.age, income: E.ARJUN.annual_income_inr, dependents: start.dependents, plan: 'return',
    household: start.household, milestones: start.milestones,
    riders: new Set(['RDR-ZG7SVA']), scrub: null,
  };

  function householdLabel(h, bank) {
    if (bank) {
      const d = [h.partner && 'spouse', h.kids && `${h.kids} child${h.kids > 1 ? 'ren' : ''}`, h.parents && '1 parent'].filter(Boolean);
      return d.length ? `Dependants: ${d.join(', ')}` : 'No financial dependants';
    }
    const d = [h.partner && 'your partner', h.kids === 1 && 'a child', h.kids === 2 && 'two children', h.parents && 'a parent'].filter(Boolean);
    if (!d.length) return 'just you';
    return d.length === 1 ? d[0] : `${d.slice(0, -1).join(', ')} and ${d[d.length - 1]}`;
  }
  const FAMILY_OF = h => householdLabel(h).replace(/^./, c => c.toUpperCase());
  let view = null, token = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const $$ = s => [...document.querySelectorAll(s)];

  // ---- writing numbers (eased, tabular, never jittering) ----
  const shown = new WeakMap();
  function write(el, value) {
    const fmt = FORMAT[el.dataset.saffronFormat] || (v => String(v));
    if (typeof value !== 'number' || !isFinite(value)) { el.textContent = value ?? '—'; shown.delete(el); return; }
    const from = shown.get(el);
    shown.set(el, value);
    if (from == null || reduce.matches || from === value) { el.textContent = fmt(value); return; }
    const t0 = performance.now(), dur = 420;
    const tick = now => {
      if (shown.get(el) !== value) return;                       // a newer value took over
      const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      const v = from + (value - from) * e;
      el.textContent = fmt(Math.abs(value) >= 1e5 ? v : Math.round(v));
      if (k < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // ---- reading controls ----
  function readInput(el) {
    const key = el.dataset.saffronInput;
    if (key === 'income') state.income = INCOME_STEPS[+el.value] ?? state.income;
    else if (key === 'plan') { if (el.type !== 'radio' || el.checked) state.plan = el.value; }
    else if (key === 'dependents') setHousehold(E.householdFrom(+el.value));
    else state[key] = +el.value;
  }

  function syncControls() {
    for (const el of $$('[data-saffron-input]')) {
      const key = el.dataset.saffronInput;
      if (key === 'income') el.value = Math.max(0, INCOME_STEPS.indexOf(state.income));
      else if (key === 'plan') { if (el.type === 'radio') el.checked = el.value === state.plan; else el.value = state.plan; }
      else if (document.activeElement !== el) el.value = state[key];
      paintRange(el);
    }
    for (const el of $$('[data-saffron-step]')) {
      const d = +el.dataset.saffronDelta, k = el.dataset.saffronStep;
      const v = (k === 'kids' ? state.household.kids : state[k]) + d;
      el.disabled = v < 0 || v > (k === 'kids' ? 2 : FAMILY.length - 1);
    }
    for (const el of $$('[data-saffron-goal-age]')) {
      const m = state.milestones[el.dataset.saffronGoalAge];
      const lim = { home: [state.age + 1, 65], university: [state.age + 1, state.age + 18], business: [state.age + 1, 60] }[el.dataset.saffronGoalAge];
      el.min = lim[0]; el.max = lim[1];
      if (document.activeElement !== el) el.value = m.age;
      el.disabled = !m.on;
      paintRange(el);
    }
  }

  function setHousehold(h) {
    state.household = { ...state.household, ...h };
    state.household.kids = Math.max(0, Math.min(2, state.household.kids | 0));
    state.dependents = (state.household.partner ? 1 : 0) + state.household.kids + (state.household.parents ? 1 : 0);
  }
  function setGoal(key, patch) {
    state.milestones = { ...state.milestones, [key]: { ...state.milestones[key], ...patch } };
  }

  // filled track for range inputs (accent colour up to the thumb)
  function paintRange(el) {
    if (el.type !== 'range') return;
    const p = (el.value - el.min) / ((el.max - el.min) || 1) * 100;
    el.style.setProperty('--fill', p + '%');
  }

  // ---- compute (latest request wins) ----
  async function compute() {
    const my = ++token;
    syncControls();
    let v;
    try {
      v = await E.protection({ age: state.age, income: state.income, dependents: state.dependents, plan: state.plan,
        household: state.household, milestones: state.milestones, riders: [...state.riders] });
    } catch (err) {
      console.error('[saffron] engine error', err);
      $$('[data-saffron-notes]').forEach(n => (n.textContent = err.message || 'The calculator is unavailable right now.'));
      return;
    }
    if (my !== token) return;
    view = v;
    state.milestones = v.story.milestones;        // keep the clamped ages
    const prices = await riderPrices(v);
    if (my !== token) return;
    v.riderPrices = prices;
    render(v);
    document.dispatchEvent(new CustomEvent('saffron:update', { detail: v }));
    scrubTo(state.scrub == null ? v.timeline.start : state.scrub);
  }

  // what each rider would add on its own to the current plan
  async function riderPrices(v) {
    const out = {};
    if (!v.quote) return out;
    const product = E.products()[v.quote.product_id];
    const base = { person: v.person, product_id: v.quote.product_id, sum_assured: v.quote.sum_assured, term: v.quote.policy_term, option: 'regular', mode: 'monthly' };
    const RIDERS = E.riders();
    await Promise.all(Object.keys(RIDERS).map(async id => {
      if (!product.riders.includes(id)) { out[id] = { available: false, reason: `Not offered on ${product.name.replace('Saffron ', '')}` }; return; }
      if (RIDERS[id].basis === 'included_free') { out[id] = { available: true, included: true, instalment: 0 }; return; }
      try {
        const q = await E.quote({ ...base, riders: [E.riderRequest(id, v.quote.sum_assured)] });
        const row = q.riders.find(r => r.rider_id === id);
        out[id] = { available: true, instalment: row.instalment, sa: row.sa };
      } catch (e) { out[id] = { available: false, reason: e.message }; }
    }));
    return out;
  }

  function render(v) {
    const q = v.quote, exit = v.timeline.milestones.find(m => m.kind === 'exit');
    const values = {
      gap: v.needs.gap, need: v.needs.recommended_cover, existing: v.needs.existing_cover,
      cover: v.plan ? v.plan.sum_assured : 0, premium: q ? q.total_instalment : 0, base: q ? q.base_instalment : 0,
      term: q ? `${q.policy_term} years` : '—', 'cover-until': q ? `age ${v.person.age + q.policy_term}` : '—',
      plan: v.plan ? v.plan.product_name.replace('Saffron ', '') : 'No new cover needed',
      refund: exit ? exit.amount : 0, 'refund-age': exit ? exit.age : '—',
      income: state.income, age: state.age, dependents: state.dependents, 'dependents-label': FAMILY_OF(state.household),
      'household-label': householdLabel(state.household), 'household-bank': householdLabel(state.household, true),
      'goal-age-home': state.milestones.home.age, 'goal-age-university': state.milestones.university.age,
      'goal-age-business': state.milestones.business.age, 'kids-count': state.household.kids,
    };
    for (const el of $$('[data-saffron-output]')) write(el, values[el.dataset.saffronOutput]);
    for (const el of $$('[data-saffron-when]')) {
      const cond = el.dataset.saffronWhen;
      el.hidden = !({ refund: !!exit, 'no-refund': !exit, covered: v.needs.well_covered, gap: !v.needs.well_covered })[cond];
    }
    for (const el of $$('[data-saffron-rider]')) {
      const id = el.dataset.saffronRider, p = v.riderPrices[id] || {};
      const on = state.riders.has(id) && p.available;
      el.setAttribute('aria-pressed', String(!!(on || p.included)));
      el.disabled = !p.available || !!p.included;
      el.title = p.available ? '' : (p.reason || '');
    }
    for (const el of $$('[data-saffron-household]')) {
      const k = el.dataset.saffronHousehold;
      el.setAttribute('aria-pressed', String(k === 'kids' ? state.household.kids > 0 : !!state.household[k]));
    }
    for (const el of $$('[data-saffron-goal]')) {
      const k = el.dataset.saffronGoal, noKids = k === 'university' && !state.household.kids;
      el.setAttribute('aria-pressed', String(state.milestones[k].on && !noKids));
      el.disabled = noKids;
      el.title = noKids ? 'Add kids first' : '';
    }
    for (const el of $$('[data-saffron-rider-price]')) {
      const p = v.riderPrices[el.dataset.saffronRiderPrice] || {};
      el.textContent = !p.available ? 'Not on this plan' : p.included ? 'Included' : `+₹${E.inr(p.instalment)}/mo`;
    }
    const notes = [...v.notes, v.riderError && `Some riders couldn't be combined: ${v.riderError}`].filter(Boolean);
    $$('[data-saffron-notes]').forEach(n => { n.textContent = notes.join(' '); n.hidden = !notes.length; });
    $$('[data-saffron-source]').forEach(n => (n.textContent = v.source === 'mock' ? 'Illustrative figures' : 'Live engine'));
    for (const el of $$('[data-saffron-scrub]')) { el.min = v.timeline.start; el.max = v.timeline.end; }
  }

  function scrubTo(age) {
    if (!view) return;
    const t = view.timeline;
    age = Math.max(t.start, Math.min(t.end, Math.round(age)));
    state.scrub = age;
    const s = t.snapshots.find(x => x.age === age);
    for (const el of $$('[data-saffron-scrub]')) { if (+el.value !== age) el.value = age; paintRange(el); el.setAttribute('aria-valuetext', `Age ${age}, year ${s.year}`); }
    for (const el of $$('[data-saffron-at]')) write(el, s[el.dataset.saffronAt]);
    const ms = t.milestones.filter(m => m.kind !== 'today');
    const here = ms.filter(m => m.age === age);
    const next = ms.find(m => m.age > age);
    for (const card of $$('[data-saffron-milestone]')) {
      const m = here[0] || next;
      card.dataset.kind = m ? m.kind : 'none';
      card.dataset.state = here.length ? 'here' : 'next';
      const [k, ti, de] = ['[data-m="when"]', '[data-m="title"]', '[data-m="detail"]'].map(q => card.querySelector(q));
      if (!m) { k.textContent = ''; ti.textContent = 'Nothing else ahead'; de.textContent = 'Your plan has done its job by this point.'; continue; }
      k.textContent = here.length ? `At ${age}` : `In ${m.age - age} year${m.age - age === 1 ? '' : 's'} · age ${m.age}`;
      ti.textContent = here.map(x => x.title).join(' · ') || m.title;
      de.textContent = (here[0] || m).detail;
    }
    document.dispatchEvent(new CustomEvent('saffron:scrub', { detail: { age, snapshot: s } }));
  }

  // ---- wiring ----
  let pending = 0;
  function schedule() { cancelAnimationFrame(pending); pending = requestAnimationFrame(compute); }

  document.addEventListener('input', e => {
    const el = e.target;
    if (el.matches('[data-saffron-scrub]')) { paintRange(el); scrubTo(+el.value); return; }
    if (el.matches('[data-saffron-goal-age]')) { setGoal(el.dataset.saffronGoalAge, { age: +el.value }); paintRange(el); schedule(); return; }
    if (el.matches('[data-saffron-input]') && el.tagName !== 'SELECT') { readInput(el); paintRange(el); state.scrub = null; schedule(); }
  });
  document.addEventListener('change', e => {
    if (e.target.matches('[data-saffron-input][type="radio"], select[data-saffron-input]')) { readInput(e.target); state.scrub = null; schedule(); }
  });
  document.addEventListener('click', e => {
    const step = e.target.closest('[data-saffron-step]');
    if (step && !step.disabled) {
      const k = step.dataset.saffronStep, d = +step.dataset.saffronDelta;
      if (k === 'kids') setHousehold({ kids: state.household.kids + d });
      else if (k === 'dependents') setHousehold(E.householdFrom(Math.max(0, Math.min(FAMILY.length - 1, state.dependents + d))));
      else state[k] += d;
      schedule();
      return;
    }
    const who = e.target.closest('[data-saffron-household]');
    if (who && !who.disabled) {
      const k = who.dataset.saffronHousehold;
      setHousehold(k === 'kids' ? { kids: state.household.kids ? 0 : 1 } : { [k]: !state.household[k] });
      document.dispatchEvent(new CustomEvent('saffron:household', { detail: { key: k, household: { ...state.household }, el: who } }));
      schedule();
      return;
    }
    const goal = e.target.closest('[data-saffron-goal]');
    if (goal && !goal.disabled) {
      const k = goal.dataset.saffronGoal;
      setGoal(k, { on: !state.milestones[k].on });
      document.dispatchEvent(new CustomEvent('saffron:goal', { detail: { key: k, on: state.milestones[k].on, el: goal } }));
      schedule();
      return;
    }
    const pill = e.target.closest('[data-saffron-rider]');
    if (pill && !pill.disabled) {
      const id = pill.dataset.saffronRider;
      state.riders.has(id) ? state.riders.delete(id) : state.riders.add(id);
      document.dispatchEvent(new CustomEvent('saffron:rider', { detail: { id, on: state.riders.has(id), el: pill } }));
      schedule();
    }
  });

  window.SaffronBind = {
    state, INCOME_STEPS, FAMILY, FORMAT,
    get view() { return view; },
    refresh: schedule,
    scrubTo,
    set(patch) { Object.assign(state, patch); schedule(); },
    setHousehold(h) { setHousehold(h); schedule(); },
    setGoal(key, patch) { setGoal(key, patch); schedule(); },
    householdLabel,
  };

  // engine choice from markup: <html data-saffron-engine="revo" data-saffron-api="http://127.0.0.1:8011">
  const html = document.documentElement;
  if (html.dataset.saffronEngine === 'revo') E.use('revo', { baseUrl: html.dataset.saffronApi || '' });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', compute, { once: true });
  else compute();
})();
