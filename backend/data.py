"""Loads the B2 data pack once. Money stays Decimal; nothing here does maths."""
from __future__ import annotations

import csv
import json
import os
import re
from decimal import Decimal
from functools import cached_property
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _find_pack() -> Path:
    env = os.environ.get("SAFFRON_DATA_DIR")
    cands = [Path(env)] if env else []
    for base in (ROOT, ROOT.parent):
        cands += [base / "B2_Life_Insurance_Needs_Finder" / "B2_Life_Insurance_Needs_Finder",
                  base / "B2_Life_Insurance_Needs_Finder"]
    for c in cands:
        if (c / "data" / "products.json").exists():
            return c
    raise FileNotFoundError("B2 data pack not found; set SAFFRON_DATA_DIR")


def _csv(path: Path) -> list[dict]:
    with open(path, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def _num(v):
    if v in ("", None):
        return None
    try:
        return int(v)
    except ValueError:
        return Decimal(v)


class Pack:
    def __init__(self, root: Path):
        self.root = root
        self.dir = root / "data"

    # ---------------- products, riders, funds ----------------
    @cached_property
    def products(self) -> list[dict]:
        return json.loads((self.dir / "products.json").read_text(encoding="utf-8"),
                          parse_float=Decimal)

    @cached_property
    def _products_by_id(self):
        return {p["product_id"]: p for p in self.products}

    def product(self, pid: str) -> dict:
        return self._products_by_id[pid]

    @cached_property
    def riders(self) -> dict[str, dict]:
        out = {}
        for r in _csv(self.dir / "riders.csv"):
            for k, v in list(r.items()):
                if k.startswith(("min_", "max_", "rate_entry", "smoker")):
                    r[k] = _num(v)
            r["available_on_product_ids"] = r["available_on_product_ids"].split(";")
            out[r["rider_id"]] = r
        return out

    @cached_property
    def funds(self) -> dict[str, dict]:
        out = {}
        for f in _csv(self.dir / "ulip_funds.csv"):
            f["fmc_pct_pa"] = Decimal(f["fmc_pct_pa"])
            out[f["fund_id"]] = f
        return out

    @cached_property
    def _mortality(self) -> dict:
        return {(int(r["attained_age"]), r["gender"], r["smoker_status"]): Decimal(r["annual_rate_per_1000_sum_at_risk_inr"])
                for r in _csv(self.dir / "ulip_mortality_charges.csv")}

    def mortality(self, age: int, gender: str, smoker: str) -> Decimal:
        return self._mortality[(min(max(age, 18), 99), gender, smoker)]

    # ---------------- premium rates ----------------
    @cached_property
    def _rates(self) -> dict:
        idx = {}
        with open(self.dir / "premium_rates.csv", encoding="utf-8", newline="") as f:
            for r in csv.DictReader(f):
                idx[(r["product_id"], r["premium_payment_option"], int(r["entry_age"]), int(r["policy_term_years"]),
                     r["gender"], r["smoker_status"])] = (Decimal(r["rate_per_1000_sa_inr"]), int(r["premium_paying_term_years"]))
        return idx

    def rate(self, pid, ppo, age, term, gender, smoker) -> Decimal | None:
        hit = self._rates.get((pid, ppo, age, term, gender, smoker))
        return hit[0] if hit else None

    def rate_row(self, pid, ppo, age, term, gender, smoker):
        return self._rates.get((pid, ppo, age, term, gender, smoker))

    def terms_with_rates(self, pid, ppo, age, gender, smoker) -> list[int]:
        return sorted(k[3] for k in self._rates if k[0] == pid and k[1] == ppo and k[2] == age and k[4] == gender and k[5] == smoker)

    # ---------------- people, advisors, assumptions ----------------
    @cached_property
    def profiles(self) -> list[dict]:
        return json.loads((self.dir / "customer_profiles.json").read_text(encoding="utf-8"))

    @cached_property
    def _profiles_by_id(self):
        return {p["profile_id"]: p for p in self.profiles}

    def profile(self, pid: str) -> dict | None:
        return self._profiles_by_id.get(pid)

    @cached_property
    def assumptions(self) -> dict:
        raw = json.loads((self.dir / "reference_assumptions.json").read_text(encoding="utf-8"))
        return {k: v["value"] for k, v in raw["assumptions"].items()}

    @cached_property
    def advisors(self) -> list[dict]:
        rows = _csv(self.dir / "advisors.csv")
        for a in rows:
            for k in ("languages", "specialisations", "consultation_modes"):
                a[k] = a[k].split(";")
            a["years_experience"] = int(a["years_experience"])
            a["rating"] = float(a["rating"])
            a["review_count"] = int(a["review_count"])
        return rows

    @cached_property
    def slots(self) -> list[dict]:
        return _csv(self.dir / "advisor_slots.csv")

    @cached_property
    def glossary(self) -> list[dict]:
        """Parse docs/glossary.md bullets into {term, definition, section, irdai}."""
        out, section = [], ""
        for line in (self.root / "docs" / "glossary.md").read_text(encoding="utf-8").splitlines():
            if line.startswith("## "):
                section = line[3:].strip()
            m = re.match(r"\s*- \*\*(.+?):\*\*\s*(.+)", line)
            if m and section != "Sources":
                d = m.group(2).strip()
                out.append({"term": m.group(1).strip(), "definition": d, "section": section, "irdai": "[IRDAI]" in d})
        return out


DATA = Pack(_find_pack())
