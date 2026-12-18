"""Read-only: extract revo 'regular pay, cover to ~60' rates for Kesaro Term and Kesaro Return."""
import csv, json, sys
revo = sys.argv[1]
prods = {r['product_id']: r for r in csv.DictReader(open(f'{revo}/data/products.csv', encoding='utf-8'))}
spec = {'PRD-X4CBUF': (10, 40), 'PRD-VDIJSF': (20, 40)}
rates = {}
for r in csv.DictReader(open(f'{revo}/data/premium_rates.csv', encoding='utf-8')):
    if r['product_id'] in spec and r['premium_payment_option'] == 'regular':
        rates[(r['product_id'], int(r['entry_age']), int(r['policy_term_years']), r['gender'], r['smoker_status'])] = float(r['rate_per_1000_sa_inr'])
out = {}
for pid, (lo, hi) in spec.items():
    p = prods[pid]
    maxmat, minage, maxage = int(p['max_maturity_age']), int(p['min_entry_age']), int(p['max_entry_age'])
    terms, table = [], {f'{g}_{s}': [] for g in ('male', 'female') for s in ('non_smoker', 'smoker')}
    for age in range(minage, maxage + 1):
        t = max(lo, min(hi, 60 - age))
        while age + t > maxmat: t -= 1
        terms.append(t)
        for k in table:
            g, s = k.split('_', 1)
            table[k].append(rates.get((pid, age, t, g, s)))
    out[pid] = {'name': p['product_name'], 'firstAge': minage, 'terms': terms,
                'bands': json.loads(p['sa_band_factors']), 'min': int(p['min_sum_assured_inr']),
                'max': int(p['max_sum_assured_inr']), 'step': int(p['sum_assured_step_inr']),
                'modalMonthly': float(p['modal_factor_monthly']), 'riders': p['riders_allowed'].split(';'),
                'incomeMultiples': json.loads(p['income_multiple_limits']), 'rates': table}
    missing = sum(v is None for col in table.values() for v in col)
    print(pid, 'ages', minage, maxage, 'missing', missing, file=sys.stderr)
print(json.dumps(out, separators=(',', ':')))
