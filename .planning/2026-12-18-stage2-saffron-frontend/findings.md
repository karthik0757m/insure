# Findings — Stage 2 (inspected `../revo` read-only, 2026-12-18)

## What revo is
- ZENITH '26 BFSI-02 entry: FastAPI backend (`backend/*.py`, Decimal maths, 263 pytest tests) + React/Vite site in `web/` (built into `web/dist`).
- **House rule in revo: the browser does no insurance maths. Every number comes from the API.** (HANDOFF §4, README "How it's built").
- Live: https://saffron-shield.onrender.com. Run locally: `python -m uvicorn backend.api:app --port 8011`.
- Dataset is fictional: "Saffron Life", "Saffron Bank", all products/riders/advisors. revo keeps an on-screen disclaimer; we must too.

## Journey (4 steps) → our `01 — 04` journey cards
1. **Your Life Story**: 7 questions (age, gender, income + growth, spend, family, loans, existing cover, savings, goals, budget, preferred term, language).
2. **Your Protection Shield**: gap figure, Net Needs ↔ Human Life Value switch, toggles (count employer cover, include retirement savings), Life Protection Timeline scrubber, "Why this number?" breakdown.
3. **Plan Sandbox**: eligible/rejected plans with reasons, cover/term/rider sliders, odometer price, Smart Savings (band-edge) alert, compare, ULIP chart.
4. **Expert Lounge**: advisors ranked by language/specialism, slot calendar, booking.

## Input fields (Person, same shape as `customer_profiles.json`)
`age` (18–99), `gender` (male|female), `annual_income_inr`, `expected_income_growth_pct`, `residency_status` (resident|nri),
`monthly_household_expenses_inr`, `dependents{spouse{age,working,annual_income_inr}, children[{age}], parents[{age}]}`,
`liabilities[{loan_type, outstanding_principal_inr, remaining_tenure_months, interest_rate_pct, emi_inr}]`,
`existing_life_cover{employer_group_inr, individual_inr}`, `savings_and_investments{liquid_savings_inr, market_investments_inr, retirement_savings_inr}`,
`goals[{goal_type, beneficiary, target_amount_today_inr, target_year}]`, `health{smoker_status, bmi}`,
`preferences{monthly_premium_budget_inr, preferred_policy_term_years, preferred_language}`.

## API endpoints we must mirror (request → response)
| Endpoint | Request | Response (keys we use) |
|---|---|---|
| POST `/api/calculate-needs` | `{person, method: net_needs|hlv, assumptions, count_employer, include_retirement}` | `gap, gross_need, assets, recommended_cover, existing_cover, needs[{label,amount,kind,detail}], offsets[], notes[], well_covered` |
| POST `/api/life-timeline` | `{person, basket[], assumptions}` | `{start, end, milestones[{age,kind,title,detail}], snapshots[{age,year,liabilities,dependents,goals_funded,cover,covers[]}]}` |
| POST `/api/recommend` | `{person, gap, budget, mode}` | basket, eligible/rejected plans with reasons, band alerts |
| POST `/api/quote` | `{person, product_id, sum_assured, term, option, mode, riders[{rider_id,sa}]}` | instalments, rider premiums, `band_alerts`, `min_sa/max_sa/step`, `options` |
- Milestone `kind`s: `today, ulip, loan, child, goal, retire, horizon`. Timeline runs current age → **85** (99 if Whole Life in basket).

## Key engine constants
- Net Needs = loans + 15-yr living costs (75% of spend continues, 5.5% inflation, 7% discount) + goals (education 8% infl.) + 6 months emergency + ₹1.5 L final expenses − savings − existing cover; **gap rounded up to ₹5 L**.
- HLV = PV of income × (1 − 30%) to age 60, 6% growth, 7% discount; homemaker ₹3 L/yr.
- Premium = rate × SA/1000 × band factor (1.10 < ₹50 L, 1.05 < ₹1 Cr, 1.00 above) × modal factor.
- Benchmarks: 30 M non-smoker ₹1 Cr 30 yrs monthly + ADB = **₹914 + ₹131 = ₹1,045/mo**. Arjun gap **₹1.1 Cr**, Kesaro Term ₹1.1 Cr 28 yrs **₹1,077/mo**.
- Demo persona **Arjun**: 32, ₹18 L/yr, ₹55k/mo spend, non-working spouse 30, child 2, ₹45 L home loan 216 mo @ 8.5% (EMI ₹40,500), ₹30 L employer cover, ₹25 L education goal 2042, budget ₹2,500/mo.

## Riders (the What-If pills)
| id | name | basis | entry rate /1000 SA (18–30 / 31–40 / 41–50 / 51–60) |
|---|---|---|---|
| RDR-LUR23D | Accidental Death Benefit | per ₹1000 rider SA, ≤ base SA, ≤ ₹1 Cr | 0.30 / 0.30 / 0.32 / 0.35 |
| RDR-I0Q2E6 | Accidental Total & Permanent Disability | same | 0.25 / 0.25 / 0.28 / 0.32 |
| RDR-GRH8AS | Critical Illness | ≤ ₹50 L, smoker ×1.4 | 2.2 / 3.6 / 6.8 / 12.0 |
| RDR-XBHTE9 | Waiver of Premium | % of base annual premium | 2.5 / 4.0 / 6.5 / 10.0 % |
| RDR-ZG7SVA | Terminal Illness (built in, free) | — | 0 |

## "Zero-cost exit" — NOT in revo
- No product, rider or field in revo models a zero-cost / special exit. Closest: **Saffron Kesaro Return** (PRD-VDIJSF), return-of-premium term: refunds 100% of base premiums if you survive the term; costs 1.75–2.5× plain term.
- So any "Zero-Cost Exit Window" milestone is mock-only until revo adds it → needs a decision (see task_plan open questions).

## Front-end constraints worth copying from revo
- White on #EA580C fails contrast (3.6:1); revo uses #C2410C for filled buttons. **White on #FF6B2C is ~2.8:1 — fails too.** Use charcoal text on saffron, or #C2410C fills.
- Mobile grids must use `minmax(0,1fr)` or wide content causes sideways scroll.
- Headless browsers throttle rAF (we saw 1 fps in Stage 1) → test animation maths with fake timestamps; judge motion in a real browser.
- `driver.js ^1.14.0` is already in this repo's `package.json` / `node_modules`.
