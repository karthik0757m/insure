# B2 — Intelligent Life Insurance Needs Finder & Digital Advisory Platform

**Saffron Bank** is a fictional Indian retail bank. It sells life insurance to its customers through its partner **Saffron Life Insurance Co.** (also fictional, website `saffronlife.example`). Its customers find life insurance confusing. They meet jargon, they have to work out cover by hand, and they get little personal guidance. So many of them abandon the buying journey.

This pack gives every team the same synthetic product catalogue, premium tables, customer profiles and advisor calendar. Use them to build and demo the platform described in the problem statement below.

> **In short**
>
> - **What you get:** data only. It holds 14 fictional life insurance products, with their premium rates, riders and ULIP funds. It also holds 200 customer profiles with 371 future goals, and 15 advisors with two weeks of consultation slots. There is also a glossary of insurance words (`docs/glossary.md`).
> - **What you build and show:** exactly what the published problem statement asks for (section 1). The task, the expected outcomes and the demonstration are as published. This pack adds nothing to them.
> - **Your choices:** how to estimate cover, which assumptions to use, how to recommend products and how to design the four stages.
> - **Remember:** Saffron Life, its products and its rates are invented. They are not real quotes and not financial advice.
> - **Start here:** run the **Hour Zero quick start** (section 4). Then open `data/products.csv` (the product catalogue).
> - **Submitting your solution:** follow the *Participant Coding Guidelines* and the organisers' instructions. They are the same for every problem statement.

> ⚠️ **Disclaimer.** Saffron Life, all its products, premium rates, riders, funds, charges, rules, advisors and customers are **fictional**, created only for the TalentAP Mega Hackathon 2026. The products are **not IRDAI-approved** and the rates are **not real quotes**. Nothing in this pack is financial, insurance, tax or legal advice. Premium levels were tuned to look broadly like the Indian market, but you must not use them for real decisions.

### Where to find things

| Section | What it tells you |
|---|---|
| 1. The problem statement (as published) | Your task, word for word |
| 2. Synthetic data notice | What is real and what is invented |
| 3. What's in the box | Every file, its row count, and the product line-up |
| 4. Hour Zero quick start | Python code that loads the data and checks your setup |
| 5. How the files fit together | How the files link, and where each input of the statement lives |
| 6. How Saffron Life works out a premium | Premium steps, a worked example, ULIPs and eligibility rules |
| 7. Data dictionary | What every column means |
| 8. Know your data | Honest warnings about the data |
| 9. Licence | Terms of use |

Insurance words are explained the first time the text below uses them. `docs/glossary.md` explains them in more detail.

---

## 1. The problem statement (as published)

> **Problem Statement**
>
> Navigating life insurance purchases is often overwhelming for retail banking customers due to complex financial jargon, manual coverage estimation, and a lack of personalized guidance. This leads to high drop-off rates and low digital sales conversion for insurance providers. BFSI institutions need an end-to-end digital advice platform that replaces static sales funnels with an intelligent needs-assessment engine—one that calculates precise coverage requirements, matches users to tailored life insurance products, and provides interactive advisory features to complete the purchase journey seamlessly.
>
> **Student Goal**
>
> Develop an interactive customer-facing web or mobile platform that captures user financial parameters, runs automated algorithms to calculate their exact life insurance needs (such as Human Life Value or Net Needs Approach), recommends appropriate insurance products based on profile matching, and offers integrated digital advice capabilities (such as policy customization, scenario modeling, and specialist consultation booking).
>
> **Expected Outcome**
>
> **Financial Needs Calculation Engine:** A functional backend algorithm that accurately evaluates user inputs (Age, Annual Income, Dependents, Outstanding Liabilities, Future Goals) to recommend an optimal life cover sum.
>
> **Algorithmic Recommendation Engine:** A dynamic decision engine that maps calculated coverage gaps, budget constraints, and risk profiles to specific insurance product types (e.g., Term Life, Whole Life, Endowment, ULIPs).
>
> **Interactive Frontend Journey:** A responsive digital interface (Web, App, or Streamlit application) leading users through a seamless four-stage experience:
>
> 1. *Assessment Questionnaire / Profile Inputs*
> 2. *Calculated Coverage Recommendation & Visual Breakdown*
> 3. *Product Selection & Interactive Benefit Tweaking (slider adjustments for premiums/tenure)*
> 4. *Digital Advisory Module (a simulated video/chat consultation scheduler with a financial advisor)*

**This pack only provides data.**

- It adds no requirements, deliverables, formulas, metrics or scoring of its own.
- You choose how to estimate cover: Human Life Value, Net Needs Approach, a mix, or something else. (Human Life Value estimates cover from the person's **income**. Net Needs Approach estimates it from the **family's needs**, minus what the family already has. See *Planning words* in `docs/glossary.md`.)
- You also choose which assumptions to use, how to recommend products and how to design the four stages.
- The default assumptions in `data/reference_assumptions.json` are **optional**. They are a convenience only: use, change or ignore them.

---

## 2. Synthetic data notice

- Every person, contact detail, product, rate and advisor in this folder is **synthetic**.
- Names are random combinations of common Indian first names and surnames. They do not refer to real people.
- Emails use the reserved `.example` domain.
- The data contains no real customer or personal data.
- The regulatory facts quoted in `docs/glossary.md` are real and cited. Everything about Saffron Life is invented.

---

## 3. What's in the box

A few words used in this table:

- **Sum assured (SA)**, or cover: the amount the policy promises to pay, for example on death.
- **Rider:** an optional add-on to a policy, for an extra benefit, usually at extra cost.
- **ULIP** (Unit Linked Insurance Plan): insurance plus a market-linked investment.
- **Non-linked products:** all the other products (Term Life, Whole Life and Endowment). Their premiums come from a rate table.
- **Sum at risk** (ULIPs only): the death benefit minus the fund value, never below 0. See section 6.2.
- **Attained age:** the person's current age.
- **JSON:** a text format for nested data (lists and objects inside a record).
- **IST:** Indian Standard Time.

| File | Rows | What it is |
|---|---|---|
| `data/products.csv` | 14 | Saffron Life's product catalogue: 5 Term Life, 2 Whole Life, 4 Endowment and 3 ULIP products. It has eligibility rules, benefits, exclusions and charges. Nested fields are stored as JSON strings (JSON text inside a cell). |
| `data/products.json` | 14 | The same catalogue, with nested fields as real JSON objects and lists. |
| `data/riders.csv` | 5 | Optional add-on riders (accidental death, accidental disability, critical illness, waiver of premium, built-in terminal illness), with eligibility and rates. |
| `data/premium_rates.csv` | 39,588 | Annual premium per ₹1,000 sum assured. There is one row for every **allowed** combination of non-linked product × premium-payment option × entry age × policy term × gender × smoker status. |
| `data/ulip_funds.csv` | 4 | The 4 investment funds available inside the ULIPs, with asset mix, risk level and fund management charge. |
| `data/ulip_mortality_charges.csv` | 328 | Yearly ULIP mortality charge (the cost of the life cover inside a ULIP) per ₹1,000 sum at risk, by attained age × gender × smoker status. |
| `data/customer_profiles.csv` | 200 | Saffron Bank customers, one row per person, flattened (nested details spread across columns). It has personal details, income, expenses, dependants, loans, existing cover, savings, health, risk appetite and budget. |
| `data/customer_profiles.json` | 200 | The same customers, nested (dependants, liabilities and goals as lists). Includes the goals. |
| `data/customer_goals.csv` | 371 | Future financial goals (child education, child marriage, retirement, house purchase, parents' care), one row per goal. Join on `profile_id`. |
| `data/reference_assumptions.json` | 16 values | **Optional** default assumptions (inflation, return, retirement age, …). Change them freely. |
| `data/advisors.csv` | 15 | Fictional Saffron Life advisors: languages, specialisations, consultation modes, rating and working hours. |
| `data/advisor_slots.csv` | 2,201 | 30-minute consultation slots from 2026-10-26 to 2026-11-07 (IST). 1,517 are `available` and the rest are already `booked`. |
| `docs/glossary.md` | — | Plain-language explanations of life-insurance terms. Regulatory facts are cited to IRDAI documents (IRDAI is India's insurance regulator). |

### Product line-up

How to read the last column:

- `regular` = pay for the whole policy term.
- `limited_N` = pay for N years only (for example `limited_10` = 10 years).
- `single` = pay once.

| product_id | Name | Type | Variant | Entry age | Premium payment options |
|---|---|---|---|---|---|
| `PRD-24CQIR` | Saffron Kesaro Loan Cover | Term Life | `decreasing_cover_term` | 18–60 | single, limited_5 |
| `PRD-02YUOF` | Saffron Kesaro Mini | Term Life | `small_cover_level_term` | 18–60 | regular |
| `PRD-VDIJSF` | Saffron Kesaro Return | Term Life | `return_of_premium_term` | 18–55 | regular, limited_10 |
| `PRD-KPBXLP` | Saffron Kesaro Rising Cover | Term Life | `increasing_cover_term` | 18–55 | regular |
| `PRD-X4CBUF` | Saffron Kesaro Term | Term Life | `level_term` | 18–65 | regular, limited_10, single |
| `PRD-BWKM04` | Saffron Amarvel Guaranteed | Whole Life | `non_par_whole_life_to_99` | 30–65 | limited_10, limited_15, single |
| `PRD-4V0ZZ7` | Saffron Amarvel Par | Whole Life | `participating_whole_life_to_100` | 18–60 | limited_10, limited_15, limited_20 |
| `PRD-7HLWPZ` | Saffron Nanhika Child Plan | Endowment | `child_endowment_with_premium_waiver` | 21–50 | regular |
| `PRD-SD9E19` | Saffron Sanvela Guaranteed | Endowment | `non_par_guaranteed_endowment` | 18–60 | regular, limited_5, limited_10 |
| `PRD-QZM4KL` | Saffron Sanvela Money Back | Endowment | `participating_money_back` | 18–50 | limited_15, limited_20 |
| `PRD-HJG1P7` | Saffron Sanvela Par | Endowment | `participating_endowment` | 18–55 | regular, limited_10 |
| `PRD-2WDWU3` | Saffron Varnex Single Premium | ULIP | `single_premium_ulip` | 18–60 | single |
| `PRD-UPERQ6` | Saffron Varnex Wealth | ULIP | `regular_pay_ulip` | 18–60 | regular |
| `PRD-OTOY8G` | Saffron Varnex Wealth Limited Pay | ULIP | `limited_pay_ulip` | 18–55 | limited_5, limited_7, limited_10 |

---

## 4. Hour Zero quick start

The code below is **Python code, not terminal commands**. Do not paste it into the terminal. You need Python and the `pandas` library; Step 4 of the main Data Guide shows how to install them.

**Part A: create `start.py`**

1. Open your problem folder (the folder that contains this `README.md` and the `data` folder).
2. In that folder, create a new file named `start.py`. VS Code is easiest. If you use Notepad, set "Save as type" to "All files", so the file is not saved as `start.py.txt`.
3. Copy all of the code below into `start.py` and save the file.

```python
import json, pandas as pd
products = pd.read_csv("data/products.csv")
rates    = pd.read_csv("data/premium_rates.csv")
riders   = pd.read_csv("data/riders.csv")
people   = json.load(open("data/customer_profiles.json", encoding="utf-8"))
goals    = pd.read_csv("data/customer_goals.csv")
slots    = pd.read_csv("data/advisor_slots.csv", parse_dates=["slot_start", "slot_end"])
assume   = {k: v["value"] for k, v in json.load(open("data/reference_assumptions.json"))["assumptions"].items()}

# rate for the worked example in section 6.1
r = rates.query("product_id == 'PRD-X4CBUF' and premium_payment_option == 'regular' and entry_age == 30 "
                "and policy_term_years == 30 and gender == 'male' and smoker_status == 'non_smoker'")
print(r.rate_per_1000_sa_inr.item())   # 1.044
```

**Part B: run `start.py`**

1. Open a terminal in your problem folder (Step 5 of the main Data Guide shows how).
2. Type the command below and press Enter.

```
python start.py
```

On Mac/Linux, type `python3` instead of `python`:

```
python3 start.py
```

**Expected output:** `1.044`. This is the premium rate used in the worked example in section 6.1. If you see it, your setup works and the data loads correctly.

What the code does:

- It loads the main files into variables: `products`, `rates`, `riders`, `goals` and `slots` are pandas tables. `people` is the list of customers from the JSON file. `assume` holds the default assumption values by name.
- It then finds one row of `premium_rates.csv` and prints its rate.

If it does not work:

- `No such file or directory`: you are not in your problem folder, or `start.py` is saved somewhere else, or it was saved as `start.py.txt` (Windows hides `.txt`).
- `ModuleNotFoundError: No module named 'pandas'`: install `pandas` (Step 4 of the main Data Guide).

Every file is small (the largest is about 2 MB) and loads in well under a second.

---

## 5. How the files fit together

```
customer_profiles.csv / .json ──(profile_id)──► customer_goals.csv
        │  age, gender, smoker_status, income, budget, preferred term …
        ▼
products.csv / .json ──(product_id)──► premium_rates.csv     (non-linked products: rate per ₹1,000 SA)
        │                     └─────► ulip_funds.csv          (ULIPs: fund options, via ulip_fund_ids)
        │                                ulip_mortality_charges.csv (ULIP monthly mortality deductions)
        └──(riders_allowed = rider_id list)──► riders.csv
advisors.csv ──(advisor_id)──► advisor_slots.csv
reference_assumptions.json  (optional defaults; not tied to any file)
```

The same links in words:

- `customer_goals.csv` links to a customer by `profile_id`.
- `premium_rates.csv` links to a non-linked product by `product_id`.
- A ULIP lists its funds in `ulip_fund_ids`. Look them up in `ulip_funds.csv`.
- ULIP mortality charges are in `ulip_mortality_charges.csv`.
- A product lists its riders in `riders_allowed` (a list of `rider_id`s). Look them up in `riders.csv`.
- `advisor_slots.csv` links to an advisor by `advisor_id`.
- `reference_assumptions.json` holds optional defaults and is not linked to any file.

### Where the statement's inputs live

| Statement input | Columns |
|---|---|
| Age | `age` |
| Annual Income | `annual_income_inr`, `expected_income_growth_pct` (plus `spouse_annual_income_inr`) |
| Dependents | `spouse_*`, `num_children`, `children_ages`, `num_dependent_parents`, `dependent_parent_ages` (JSON: `dependents`) |
| Outstanding Liabilities | `home_/car_/personal_/education_loan_*` columns (JSON: `liabilities`) |
| Future Goals | `customer_goals.csv` (JSON: `goals`) |
| Budget constraints | `monthly_premium_budget_inr`, `preferred_policy_term_years` |
| Risk profile | `risk_appetite`, `smoker_status`, `health_conditions`, `bmi` |

The profiles are ready-made test users. Your questionnaire may also accept any other inputs; that is your choice.

---

## 6. How Saffron Life works out a premium

This section describes the fictional insurer's price list and product rules. Like the tables themselves, it is product data: these are the prices Saffron Life charges. How you present them is up to you.

Words used in this section:

- **Premium:** what the customer pays for the policy.
- **Policy term:** how long the policy (and the cover) lasts.
- **Premium-paying term:** how many years premiums are paid. With `regular` pay it equals the policy term.
- **Entry age:** the customer's age when the policy starts.
- **Life assured:** the person whose life is covered.
- **Mode:** how often premiums are paid (annual, half-yearly, quarterly or monthly).
- **Modal factor:** the number that turns the annual premium into one instalment for a mode.

### 6.1 Non-linked products (Term Life, Whole Life, Endowment)

There are five steps.

#### Step 1: Find the rate

Look up one row in `premium_rates.csv`. Match all six of these columns: `product_id`, `premium_payment_option`, `entry_age` (the customer's `age`), `policy_term_years`, `gender` and `smoker_status`.

**If no row exists, that combination is not allowed.** For example, the term would run past the product's maximum maturity age.

#### Step 2: Base annual premium

```
Base annual premium = rate_per_1000_sa_inr × (sum assured ÷ 1,000) × sum-assured band factor
```

In words: the rate is the yearly price (for single pay, the one-time price) of each ₹1,000 of cover. Multiply it by the number of thousands of cover, then by the band factor.

- The **band factor** comes from the product's `sa_band_factors`. Larger covers get a lower rate per ₹1,000.
- Pick the band where `min_sa_inr` ≤ sum assured ≤ `max_sa_inr` (`null` = no upper limit).
- For increasing- and decreasing-cover products, "sum assured" always means the **initial** sum assured. This applies to the rate lookup, band factor, limits and riders.

#### Step 3: Riders (optional)

When riders can be added:

- Riders can be added only with `regular` or `limited_N` pay, never with `single` pay.
- The rider premium is paid every year, together with the base premium, for the base premium-paying term.
- Rider cover lasts for that same period. With limited pay, the rider therefore ends when base premiums end.
- Cover and premiums also stop if the life assured reaches the rider's `max_cover_age`.

How to price each rider in the product's `riders_allowed` depends on the rider's `rate_basis`:

| `rate_basis` | Rider annual premium |
|---|---|
| `per_1000_rider_sa` | rate for the customer's entry-age band × (rider sum assured ÷ 1,000) × `smoker_multiplier` (smokers only) |
| `pct_of_base_annual_premium` (waiver of premium) | rate % × base annual premium (after the band factor) × `smoker_multiplier` (smokers only) |
| `included_free` | built-in benefit, ₹0 |

The rate for each entry-age band is in the columns `rate_entry_age_18_30` … `rate_entry_age_61_65` of `riders.csv`. "Smokers only" means: multiply by `smoker_multiplier` only if the customer is a smoker.

**Rider limits.** All of these must hold:

1. The customer's entry age must be within the rider's `min_entry_age`–`max_entry_age`.
2. Rider sum assured must be between `min_rider_sa_inr` and `max_rider_sa_inr`. It must also be ≤ `max_rider_sa_pct_of_base_sa` % of the base sum assured.
3. Waiver of premium needs entry age + premium-paying term ≤ 70.
4. Add up the **annual** premiums of all riders in one `rider_category`. That total must not exceed `max_premium_pct_of_base_premium` % of the **annual** base premium. The limit is 100% for health riders, and 30% for all `other` riders together.

#### Step 4: Instalment

For regular or limited pay:

```
Instalment = annual premium × the product's modal factor for the chosen mode
```

- The modal factors are in `modal_factor_annual`, `_half_yearly`, `_quarterly` and `_monthly`.
- Paying more often costs slightly more in total. For example, 12 × 0.0875 = 1.05: twelve monthly instalments cost 1.05 times the annual premium.
- Round the base instalment and each rider's instalment **separately** to the nearest rupee. Halves round up.
- The total instalment is the sum of these rounded amounts.
- Use exact decimal arithmetic for this rounding (for example Python `decimal.Decimal`). In ordinary floating point, 10,440 × 0.0875 comes out as 913.4999… instead of exactly 913.5, and would round down.

For `single` pay, the "annual" premium is a one-time premium. Modal factors do not apply. Round it to the nearest rupee.

#### Step 5: Taxes

Premiums in this pack are the full amounts payable. Taxes are not modelled.

#### Worked example

The customer and the choice:

- **Product:** Saffron Kesaro Term (`PRD-X4CBUF`)
- **Customer:** male, age 30, non-smoker
- **Cover:** ₹1 crore, 30-year term, regular pay, monthly mode
- **Rider:** a ₹50 lakh accidental death rider (`RDR-LUR23D`)

The steps (numbered for this example only; they are not the Step 1–5 headings above):

1. **Find the rate.** The `premium_rates.csv` row gives 1.044 per ₹1,000.
2. **Base annual premium.** ₹1 crore is 10,000 × ₹1,000. The band factor for ₹1 crore is 1.00. So 1.044 × 10,000 × 1.00 = **₹10,440**.
3. **Rider annual premium.** The rider's rate at entry age 30 (column `rate_entry_age_18_30`) is 0.3. ₹50 lakh is 5,000 × ₹1,000. So 0.3 × 5,000 = **₹1,500**.
4. **Check the rider limit.** The rider here is 14% of the base premium. This is within the 30% limit for non-health riders.
5. **Monthly instalments.** The monthly modal factor is 0.0875. Base: ₹10,440 × 0.0875 → ₹914 after rounding. Rider: ₹1,500 × 0.0875 → ₹131 after rounding.
6. **Total.** ₹914 + ₹131 = **₹1,045 per month**.

### 6.2 ULIPs

**How the premium works:**

- ULIPs have no rate table.
- The customer chooses the annualised premium (the premium for one year, or the one-time premium for single pay), between `min_annual_premium_inr` and `max_annual_premium_inr`.
- The instalment is annualised premium × modal factor (1, 1/2, 1/4 or 1/12; no loading, so paying more often costs nothing extra). Round it to the nearest rupee.
- The **sum assured** = annualised premium (or single premium) × one of the multiples in `sa_multiple_of_annual_premium`. The allowed multiples depend on entry age.
- An accidental death rider, where allowed, is priced as in §6.1 on top of the ULIP premium. Its 30% cap is measured against the annualised ULIP premium.

**Charges.** All charges are in `ulip_charges` (JSON). Charge schedules are lists of `{from_year, to_year, …}` bands. `to_year: null` means "and every later year".

**How a ULIP fund grows.** Below is **one common simplification** of how a ULIP fund evolves. Use it, or model the product your own way:

1. Premium received → minus the **premium allocation charge** (% of premium, by policy year) → the rest buys units in the chosen fund(s).
2. Every month, deduct the **policy administration charge** (₹/month) and the **mortality charge** (formula below this list).
3. The fund grows at the fund's gross return minus its **fund management charge** (`fmc_pct_pa`). Monthly, for example, that is (1 + gross − FMC)^(1/12) − 1. This turns the yearly net return into a monthly one. Attained age (the current age) = entry age + completed policy years.
4. Death benefit = highest of the sum assured, the fund value and 105% of premiums paid. Maturity benefit = fund value.

The mortality charge in step 2:

```
mortality charge = (rate from ulip_mortality_charges.csv for the current age ÷ 12) × sum at risk ÷ 1,000
sum at risk      = max(death benefit − fund value, 0)
```

In words: each month the customer pays for the part of the death benefit that the fund itself does not yet cover.

**Returns and lock-in.** No past fund returns are given, because the funds are fictional. If you project fund values, you can use the gross-return scenarios of 4% and 8% a year in `reference_assumptions.json` (optional, like every value there). They follow the rates IRDAI currently requires in benefit illustrations (see the glossary). They are scenarios, not forecasts. ULIPs have a **5-year lock-in** (see *Lock-in period* in the glossary).

### 6.3 Eligibility rules in `products.csv`

**Age and term**

- Entry age must be between `min_entry_age` and `max_entry_age`. Entry age is the age at last birthday, which is the `age` column.
- Entry age + policy term must be ≤ `max_maturity_age`.
- Whole Life products cover to a fixed age. So the policy term is that age minus the entry age.

**Sum assured**

- Sum assured must be between `min_sum_assured_inr` and `max_sum_assured_inr`, in steps of `sum_assured_step_inr`.

**Income**

- Annual income must be ≥ `min_annual_income_inr`. A retiree's pension counts as income.

**Cover caps** (Saffron's fictional financial-underwriting rule, which limits cover to a multiple of income)

These caps are checked on the whole basket a customer buys. Both must hold:

1. **Total individual cover** after the purchase must not exceed `max_multiple_of_annual_income` × income for the customer's age band (`income_multiple_limits`, the same table for every product). Total = existing `individual_life_cover_inr` + the sum assured of every new Saffron policy. ULIP sum assured is included. Employer group cover is not counted.
2. The new **non-term** sum assured (Whole Life + Endowment + ULIP policies bought together) must also not exceed `max_new_non_term_sa_multiple_of_income` × income (10×).

*Example:* a customer aged 34 with income ₹12 lakh and existing individual cover of ₹50 lakh.

1. The multiple for age 34 is 25. Overall cap = 25 × 12 lakh = ₹3 crore.
2. So new cover of up to ₹3 crore − ₹50 lakh existing = ₹2.5 crore is allowed in total.
3. Of that, Whole Life, Endowment and ULIP sum assured together can be at most ₹1.2 crore.

**People with no income** (`annual_income_inr` = 0)

- They can buy a product only if `non_earning_applicant_allowed` is true and their spouse works and has income.
- Their total individual cover (existing plus new) is then capped at `non_earning_max_cover_inr`.
- It is also capped at `non_earning_max_multiple_of_spouse_income` × the spouse's income, when that column is filled.
- `min_annual_income_inr` and `income_multiple_limits` do not apply to them.

**Health**

- Saffron's tables assume standard health. `health_conditions` and `bmi` are not used by any rate or rule in this pack.
- Real insurers may charge more or decline. How (or whether) you use these fields is your choice.

**Other rules**

- `premium_payment_rules` and `extra_rules` hold product-specific conditions.
- NRIs (non-resident Indians) can buy only products with `nri_eligible = true`.

---

## 7. Data dictionary

How to read these tables:

- Missing values are empty cells in CSV and `null` in JSON.
- Money is in Indian rupees (₹).
- Lists inside CSV cells are separated by `;`.
- In the "Can be missing?" column, an entry such as "ULIPs only" means the value is empty only for that group.

### 7.1 `products.csv` / `products.json`

| Column | Type | Description | Example | Can be missing? |
|---|---|---|---|---|
| `product_id` | string | Unique product ID. | `PRD-X4CBUF` | No |
| `product_name` | string | Fictional product name. | `Saffron Kesaro Term` | No |
| `product_type` | string | `Term Life`, `Whole Life`, `Endowment` or `ULIP`. | `Term Life` | No |
| `variant` | string | Design variant, e.g. `level_term`, `increasing_cover_term`, `return_of_premium_term`, `decreasing_cover_term`, `participating_endowment`, `participating_money_back`, `regular_pay_ulip`. | `level_term` | No |
| `participation` | string | `non_par` (fixed benefits), `par` (shares in profits through non-guaranteed bonuses) or `linked` (ULIP). | `non_par` | No |
| `plain_language_summary` | string | One or two sentences a customer can understand. | | No |
| `min_entry_age`, `max_entry_age` | int | Allowed age at entry (completed years). | `18`, `65` | No |
| `max_maturity_age` | int | Age by which the policy (and cover) must end. Whole Life: the fixed cover-to age. | `85` | No |
| `min_sum_assured_inr`, `max_sum_assured_inr`, `sum_assured_step_inr` | int | Allowed sum assured range and step. Empty for ULIPs (SA comes from the premium). | `2500000`, `250000000`, `100000` | ULIPs only |
| `policy_term_rule` | string | Allowed policy terms in words. | `Any whole number of years from 10 to 40` | No |
| `allowed_policy_terms` | string | Machine-readable form: `10-40` (range), `10;15;20` (list) or `to_age_100` (whole life). | `10-40` | No |
| `min_policy_term_years`, `max_policy_term_years` | int | Shortest and longest term. Empty for Whole Life. | `10`, `40` | Whole Life only |
| `premium_payment_options` | string | Allowed options: `regular` (pay for the whole term), `limited_N` (pay for N years), `single` (pay once). | `regular;limited_10;single` | No |
| `premium_payment_rules` | string | Extra conditions on the options. | `limited_10 needs policy term >= 15` | Yes |
| `premium_modes` | string | Instalment frequencies for regular/limited pay. | `annual;half_yearly;quarterly;monthly` | No |
| `modal_factor_annual` … `modal_factor_monthly` | float | Multiply the annual premium by this to get one instalment. | `0.0875` | Single-pay-only products |
| `sa_band_factors` | JSON list | `[{min_sa_inr, max_sa_inr, factor}]`. Multiply the base premium by the factor of the band the SA falls in. Empty for ULIPs. | | ULIPs only |
| `min_annual_premium_inr`, `max_annual_premium_inr` | int | ULIPs only: allowed annualised (or single) premium. | `24000` | Non-ULIPs |
| `sa_multiple_of_annual_premium` | JSON object | ULIPs only: allowed SA multiples of the annualised premium, by entry age. | `{"entry_age_upto_44":[10,15,20],"entry_age_45_plus":[7,10]}` | Non-ULIPs |
| `min_annual_income_inr` | int | Minimum annual income to apply. | `300000` | No |
| `income_multiple_limits` | JSON list | `[{min_age, max_age, max_multiple_of_annual_income}]`: max total individual life cover (existing + new) as a multiple of income (§6.3). | | No |
| `max_new_non_term_sa_multiple_of_income` | int | Whole Life / Endowment / ULIP only: cap on the new non-term sum assured bought together, as a multiple of income (§6.3). | `10` | Term products |
| `non_earning_applicant_rule` | string | The rule for people with no income, in words. | | No |
| `non_earning_applicant_allowed` | bool | Can a person with no income (whose spouse earns) buy this product? | `True` | No |
| `non_earning_max_cover_inr` | int | Their cap on total individual cover. | `10000000` | Yes (not allowed) |
| `non_earning_max_multiple_of_spouse_income` | int | Extra cap: this × the spouse's annual income. Empty = no such cap. | `10` | Yes |
| `riders_allowed` | string / list | `rider_id`s that can be attached. | `RDR-…;RDR-…` | Yes (none) |
| `ulip_fund_ids` | string / list | ULIPs only: `fund_id`s you may invest in. | | Non-ULIPs |
| `death_benefit`, `maturity_benefit`, `survival_benefits` | string | What is paid and when. | | No |
| `key_features`, `key_exclusions` | string | Plain-language features and simplified exclusions. | | No |
| `surrender_and_lock_in` | string | What happens if the customer stops paying or surrenders (ends the policy early). Surrender values are described but not tabulated. | | No |
| `lock_in_years` | int | 5 for ULIPs. | `5` | Non-ULIPs |
| `medical_underwriting` | string | When medical tests are needed (simplified). | | No |
| `nri_eligible` | bool | Can a non-resident Indian buy it? | `True` | No |
| `illustrative_bonus_4pct_scenario_per_1000_sa_pa`, `illustrative_bonus_8pct_scenario_per_1000_sa_pa` | int | Participating products only: illustrative yearly simple reversionary bonus (a bonus added each year to the benefits; see the glossary) per ₹1,000 SA under the 4% and 8% gross-return scenarios. **Not guaranteed.** Terminal bonus is not illustrated. | `5`, `27` | Non-par products |
| `ulip_charges` | JSON object | ULIPs only. Keys:<br>`premium_allocation_charge_pct` (list of `{from_year, to_year, pct}`, % of each premium paid in those policy years);<br>`policy_admin_charge_inr_per_month` (list of `{from_year, to_year, inr}`);<br>`discontinuance_charge` (list of `{policy_year, pct, max_inr}`) with `discontinuance_charge_basis`;<br>`switches`, `partial_withdrawal` (objects);<br>`mortality_charge` and `fund_management_charge` (text). | | Non-ULIPs |
| `extra_rules` | JSON object | Product-specific extras: the child's age range for Saffron Nanhika Child Plan; the cover schedule for Saffron Kesaro Loan Cover. | `{"child_age_min":0,"child_age_max":15}` | Yes |
| `pricing_source` | string | `premium_rates.csv` or `ulip_premium_chosen_by_customer`. | | No |

### 7.2 `riders.csv`

| Column | Type | Description | Example | Can be missing? |
|---|---|---|---|---|
| `rider_id` | string | Unique rider ID. | `RDR-LUR23D` | No |
| `rider_name` | string | Fictional rider name. | `Saffron Life Accidental Death Benefit Rider` | No |
| `rider_category` | string | `health` (premium cap 100% of base), `other` (all non-health riders together capped at 30% of base) or `built_in`. | `other` | No |
| `benefit` | string | What the rider pays. | | No |
| `available_on_product_ids` | string | `;`-separated product IDs. | | No |
| `min_entry_age`, `max_entry_age`, `max_cover_age` | int | Rider eligibility. Rider cover stops at `max_cover_age` even if the base policy continues. | `18`, `65`, `70` | No |
| `min_rider_sa_inr`, `max_rider_sa_inr` | int | Rider sum assured limits. | `100000`, `10000000` | Yes (not SA-based) |
| `max_rider_sa_pct_of_base_sa` | int | Rider SA may be at most this % of the base sum assured. | `100` | Yes (not SA-based) |
| `rider_sa_rule` | string | Rider SA rule in words. | | No |
| `rate_basis` | string | `per_1000_rider_sa`, `pct_of_base_annual_premium` or `included_free`. | | No |
| `rate_entry_age_18_30` … `rate_entry_age_61_65` | float | Rate for the customer's entry-age band (₹ per ₹1,000 rider SA, or % of base annual premium). Empty = not available at that age. | `0.30` | Yes |
| `smoker_multiplier` | float | Multiply the rider premium by this for smokers. | `1.4` | No |
| `max_premium_pct_of_base_premium` | int | Limit on rider premium(s) in this category as % of the base premium. | `30` | Built-in only |
| `rider_term_rule`, `key_exclusions` | string | Term and exclusion notes. | | No |

### 7.3 `premium_rates.csv`

None of the columns can be missing.

| Column | Type | Description | Example |
|---|---|---|---|
| `product_id` | string | Non-linked product. | `PRD-X4CBUF` |
| `premium_payment_option` | string | `regular`, `limited_5`, `limited_10`, `limited_15`, `limited_20` or `single`. | `regular` |
| `premium_paying_term_years` | int | Years of premium payment (= policy term for regular; 1 for single). | `30` |
| `entry_age` | int | Age at entry. | `30` |
| `policy_term_years` | int | Policy term in years. | `30` |
| `gender` | string | `male` or `female`. | `male` |
| `smoker_status` | string | `smoker` or `non_smoker`. | `non_smoker` |
| `rate_per_1000_sa_inr` | float | Annual premium (or single premium) per ₹1,000 sum assured, before the SA band factor, modal factor and riders. | `1.044` |

How the rates behave:

- Rates rise with entry age.
- Smokers pay more than non-smokers, and women pay less than men.
- For pure-protection products (level and increasing term), longer terms cost more per year.
- For savings-type products (endowments), longer terms cost **less** per year, because the maturity payout is funded over more years.
- Return-of-premium term sits in between. At younger ages longer terms are cheaper per year, while at older ages they are dearer.

### 7.4 `ulip_funds.csv`

| Column | Type | Description | Example |
|---|---|---|---|
| `fund_id` | string | Unique fund ID. | |
| `fund_name` | string | Fictional fund name. | `Saffron Varnex Equity Fund` |
| `asset_class` | string | `equity`, `hybrid`, `debt`, `money_market`. | `equity` |
| `equity_pct_min` … `money_market_pct_max` | int | Allowed asset-allocation ranges (%). | `80`, `100` |
| `risk_level` | string | `high`, `moderate`, `low_to_moderate`, `low`. | `high` |
| `fmc_pct_pa` | float | Fund management charge, % of fund value per year. | `1.35` |
| `objective` | string | Plain-language objective. | |
| `available_on_product_ids` | string | ULIPs offering this fund. | |

### 7.5 `ulip_mortality_charges.csv`

| Column | Type | Description | Example |
|---|---|---|---|
| `attained_age` | int | Current age (18–99). | `35` |
| `gender` | string | `male` / `female`. | `male` |
| `smoker_status` | string | `smoker` / `non_smoker`. | `non_smoker` |
| `annual_rate_per_1000_sum_at_risk_inr` | float | Yearly charge per ₹1,000 sum at risk. Divide by 12 for the monthly deduction. | `0.959` |

### 7.6 `customer_profiles.csv` / `customer_profiles.json`

The JSON holds the same people as the CSV, but nested, and some keys are named differently.

- Top-level scalar keys (`profile_id` … `monthly_household_expenses_inr`, `profile_date`) match the CSV.
- The nested parts map like this:

| JSON | CSV equivalent |
|---|---|
| `dependents.spouse` = `{age, working, annual_income_inr}` or `null` | `spouse_age`, `spouse_working`, `spouse_annual_income_inr` |
| `dependents.children` = `[{age}]`, `dependents.parents` = `[{age}]` | `children_ages`, `dependent_parent_ages` (and the counts) |
| `liabilities` = `[{loan_type, outstanding_principal_inr, remaining_tenure_months, interest_rate_pct, emi_inr}]` (only loans that exist) | `{loan_type}_loan_outstanding_inr`, `_remaining_months`, `_interest_rate_pct`, `_emi_inr` |
| `existing_life_cover` = `{employer_group_inr, individual_inr}` | `employer_group_life_cover_inr`, `individual_life_cover_inr` |
| `savings_and_investments` = `{liquid_savings_inr, market_investments_inr, retirement_savings_inr}` | same names |
| `goals` = `[{goal_id, goal_type, beneficiary, target_amount_today_inr, target_year, priority}]` | `customer_goals.csv` |
| `health` = `{smoker_status, bmi, conditions: [..]}` | `smoker_status`, `bmi`, `health_conditions` (`;` string, `none` = empty list) |
| `preferences` = `{risk_appetite, monthly_premium_budget_inr, preferred_policy_term_years, preferred_language}` | same names |

The CSV columns (EMI = the fixed monthly loan instalment):

| Column | Type | Description | Example | Can be missing? |
|---|---|---|---|---|
| `profile_id` | string | Unique customer ID. | `CUS-05BBOODC` | No |
| `full_name` | string | Synthetic name. | | No |
| `age` | int | Age in completed years on `profile_date`. | `34` | No |
| `gender` | string | `male` / `female`. | | No |
| `city` | string | Home city in India. | `Pune` | No |
| `city_tier` | int | Saffron Bank's own city segment: 1 = large metro, 2 = large city, 3 = smaller city. This is a bank segment, not an official classification. | `1` | No |
| `residency_status` | string | `resident` or `nri` (non-resident Indian). | `resident` | No |
| `country_of_residence` | string | Country where the customer lives now. | `India` | No |
| `marital_status` | string | `single`, `married`, `divorced`, `widowed`. | | No |
| `employment_type` | string | `salaried_private`, `salaried_government`, `self_employed_professional`, `business_owner`, `gig_or_contract`, `homemaker`, `retired`. | | No |
| `occupation` | string | Job description. | `Data analyst` | No |
| `annual_income_inr` | int | Customer's own gross annual income (pension for retirees; 0 for homemakers). | `1230000` | No |
| `expected_income_growth_pct` | float | Customer's own expectation of yearly income growth (%). | `6.5` | No |
| `monthly_household_expenses_inr` | int | Whole household's monthly living expenses, **excluding loan EMIs and insurance premiums**. | `51000` | No |
| `spouse_age`, `spouse_working`, `spouse_annual_income_inr` | int / `true`/`false` / int | Spouse details. | `33`, `true`, `540000` | Yes (no spouse) |
| `num_children`, `children_ages` | int / string | Number of children and their ages (`;`-separated). Adult children are listed too. Whether they count as dependants is your call. | `2`, `9;4` | `children_ages` empty if none |
| `num_dependent_parents`, `dependent_parent_ages` | int / string | Parents who depend financially on the customer. | `2`, `64;61` | ages empty if none |
| `{home,car,personal,education}_loan_outstanding_inr` | int | Outstanding principal of that loan (0 = no such loan). | `2550000` | No |
| `{…}_loan_remaining_months` | int | Months of EMIs left. | `262` | No (0 = no loan) |
| `{…}_loan_interest_rate_pct` | float | Interest rate (% a year). | `8.4` | Yes (no loan) |
| `{…}_loan_emi_inr` | int | Monthly EMI. | `21275` | No (0 = no loan) |
| `employer_group_life_cover_inr` | int | Life cover from the employer's group policy (usually ends when the person leaves the job). | `2800000` | No |
| `individual_life_cover_inr` | int | Life cover from individual policies the customer already holds (all insurers). | `5000000` | No |
| `liquid_savings_inr` | int | Bank balance and fixed deposits. | `214000` | No |
| `market_investments_inr` | int | Mutual funds, shares and similar. | `1252000` | No |
| `retirement_savings_inr` | int | EPF / PPF / NPS and similar long-term retirement money. | `973000` | No |
| `num_goals` | int | Number of rows for this customer in `customer_goals.csv`. | `3` | No |
| `smoker_status` | string | `smoker` / `non_smoker` (any tobacco use). | | No |
| `bmi` | float | Body-mass index. | `24.6` | Yes |
| `health_conditions` | string | `none`, or `;`-separated from `hypertension`, `type2_diabetes`, `asthma`, `thyroid`. | `none` | No |
| `risk_appetite` | string | Self-declared investment risk appetite: `low`, `medium`, `high`. | `medium` | No |
| `monthly_premium_budget_inr` | int | The most the customer says they can pay per month for all new life insurance. | `1900` | No |
| `preferred_policy_term_years` | int | Policy term the customer would like. Empty = no preference. | `25` | Yes |
| `preferred_language` | string | Language the customer prefers for a consultation (matches `advisors.languages`). | `Tamil` | No |
| `profile_date` | date | Date the profile was captured. Ages are as of this date. If you need a quote date, you can use this date (optional). | `2026-10-01` | No |

### 7.7 `customer_goals.csv` (also inside `customer_profiles.json` → `goals`)

| Column | Type | Description | Example |
|---|---|---|---|
| `goal_id` | string | Unique goal ID. | `GOL-0F73HQY9` |
| `profile_id` | string | Customer. | `CUS-05BBOODC` |
| `goal_type` | string | `child_education`, `child_marriage`, `retirement`, `house_purchase`, `parents_care`. | `child_education` |
| `beneficiary` | string | `child_1`, `child_2`, … (children numbered in the order of `children_ages`, oldest first), `self`, `self_and_spouse`, `family`, `parents`. | `child_1` |
| `target_amount_today_inr` | int | Cost of the goal **in today's rupees** (before inflation). | `1950000` |
| `target_year` | int | Calendar year the money is needed. | `2029` |
| `priority` | string | `high`, `medium`, `low`. | `high` |

### 7.8 `reference_assumptions.json`

The file has this shape:

`{"about": …, "as_of_date": …, "assumptions": {name: {"value": …, "meaning": …}}}`

Each assumption has a `value` and a `meaning`. All values are **optional defaults**:

| Name | Default | Meaning |
|---|---|---|
| `general_inflation_pct_pa` | 5.5 | Yearly rise in everyday living costs. |
| `education_inflation_pct_pa` | 8.0 | Yearly rise in education costs (often assumed higher than general inflation). |
| `post_tax_return_on_payout_pct_pa` | 7.0 | Return the family is assumed to earn, after tax, on an insurance payout invested conservatively. Often used as the discount rate when converting future amounts to today's value. |
| `default_income_growth_pct_pa` | 6.0 | A single income-growth value you can use instead of each profile's own expected_income_growth_pct, if you prefer. |
| `retirement_age` | 60 | Age at which earned income is assumed to stop. |
| `self_consumption_share_of_income_pct` | 30 | Share of a person's own income that they spend on themselves (and that the family would therefore not need). Commonly deducted in Human Life Value style calculations. |
| `household_expense_share_of_deceased_pct` | 25 | Share of monthly household expenses that would stop if the insured person died. Commonly deducted when estimating the family's future expenses. |
| `child_dependency_end_age` | 25 | Age until which a child is assumed to be financially dependent. |
| `life_expectancy_age` | 85 | Age up to which a dependent spouse or parent may need support, if you choose to model that. |
| `emergency_fund_months` | 6 | Months of household expenses to keep as an emergency buffer for the family. |
| `final_expenses_inr` | 150000 | One-time costs at death (funeral, legal and administrative). |
| `homemaker_services_value_annual_inr` | 300000 | Yearly cost of replacing a homemaker's unpaid work (childcare, cooking, household management). One possible way to value cover for a person without income. |
| `count_employer_group_cover` | true | Whether to count employer group life cover as existing cover. Group cover usually lasts only while the person stays with that employer, so some planners count it partly or not at all. |
| `count_retirement_savings_as_available_assets` | false | Whether retirement savings (EPF/PPF/NPS and similar) count as money available to the family. Many planners leave them out. |
| `cover_rounding_inr` | 500000 | If you want to round a recommended cover, one option is to round up to a multiple of this amount. |
| `benefit_illustration_gross_returns_pct` | [4, 8] | Gross investment-return scenarios that IRDAI currently requires insurers to use in benefit illustrations for savings and ULIP products (see docs/glossary.md). Useful for projecting ULIP fund values or participating bonuses; they are not predictions or guarantees. |

### 7.9 `advisors.csv`

| Column | Type | Description | Example |
|---|---|---|---|
| `advisor_id` | string | Unique advisor ID. | |
| `advisor_name` | string | Synthetic name. | |
| `languages` | string | `;`-separated languages spoken. | `Telugu;English` |
| `specialisations` | string | `;`-separated areas, e.g. `term_protection`, `child_planning`, `retirement_planning`, `ulip_and_investments`, `nri_clients`, `senior_citizens`, `home_loan_protection`, `high_net_worth`, `women_and_homemakers`, `first_time_buyers`, `business_owners`, `gig_and_self_employed`, `endowment_and_savings`, `whole_life_and_legacy`, `claims_and_policy_servicing`. | |
| `consultation_modes` | string | `;`-separated subset of `video`, `chat`, `phone`. | `video;chat` |
| `years_experience` | int | Years of experience. | `9` |
| `rating`, `review_count` | float, int | Average customer rating (1–5) and number of reviews. | `4.5`, `210` |
| `working_days` | string | `Mon-Fri`, `Mon-Sat` or `Tue-Sun`. | `Mon-Sat` |
| `shift_start`, `shift_end`, `lunch_break` | string | Working hours, IST (`HH:MM`). | `10:00`, `18:00`, `13:00-14:00` |
| `email` | string | Fictional address on `saffronlife.example`. | |

### 7.10 `advisor_slots.csv`

| Column | Type | Description | Example |
|---|---|---|---|
| `slot_id` | string | Unique slot ID. | |
| `advisor_id` | string | Advisor. | |
| `slot_start`, `slot_end` | timestamp | Start/end, local IST, `YYYY-MM-DDTHH:MM:SS`. Each slot is 30 minutes. | `2026-10-26T10:00:00` |
| `status` | string | `available` or `booked` (already taken by another customer). | `available` |

About the calendar:

- A slot can be held in any of the advisor's `consultation_modes`.
- The calendar covers the two weeks 2026-10-26 to 2026-11-08. The last day is Diwali, so the last slots fall on 2026-11-07.
- There are also no slots on an advisor's days off, in lunch breaks, or on one random leave day for some advisors.
- The file is a snapshot. Bookings your app makes are your app's own state, and so is the chosen mode.

---

## 8. Know your data (honest warnings)

- **Everything is fictional.** Product rules and rates are internally consistent but invented. Do not compare them with real insurers' prices, and do not present them as real prices.
- **The profiles are deliberately varied.** Some are routine. Others are tricky on purpose:
    - people with no income;
    - people close to or beyond product age limits;
    - budgets far too small for their family's needs;
    - people who are already well covered;
    - very high earners whose needs exceed what a single product allows;
    - NRIs;
    - gig workers with low incomes;
    - single parents and people supporting only their parents.
- **Some fields are blank on purpose.** `preferred_policy_term_years` is empty when the customer has no preference. `bmi` is sometimes not recorded. Spouse fields are empty for customers without a spouse. Loan interest rates are empty when there is no such loan.
- **Retirement goals belong to the customer.** Whether a customer's own retirement goal should count in a *life cover* calculation is a design choice. So is whether adult children, a working spouse, employer group cover or retirement savings should count.
- **`premium_rates.csv` lists only allowed combinations.** It can be used to drive tenure/premium sliders: a missing row means "not allowed".
- **Rider rates are simplified.** They vary only by entry-age band and smoker status, not by term or gender.
- **Sum-assured bands create small jumps.** Larger covers get a lower rate per ₹1,000. So a cover just below a band edge (e.g. ₹49 lakh) can cost slightly more than one at the edge (₹50 lakh). This is common in real term-plan pricing too.
- **Premium sliders can move premium or tenure.** Rates exist for every allowed whole-year term. So you can recompute the premium for any term the customer picks, or search for the cover that fits a budget.
- **Advisor slots** cover two weeks of business hours. About 31% are already booked. Busier advisors and evening/weekend slots fill faster.
- Surrender values, bonuses actually declared, claim experience and taxes are not included.

---

## 9. Licence

Synthetic data generated.
