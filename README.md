# insure by saffron

A life-cover needs finder for ZENITH '26 (BFSI-02), built on the B2 Life Insurance Needs Finder data pack.
Four steps: your details → the cover your family would need → a plan sandbox → booking an advisor.

> Saffron Life, its plans, riders, rates and advisors are **fictional** (from the hackathon data pack).
> Prices are illustrative, not quotes or advice.

## What's inside

- `backend/`: FastAPI engine. Decimal pricing with `ROUND_HALF_UP` (README §6), eligibility on the whole basket (§6.3),
  Net Needs and HLV, recommendations, what-ifs, advisor booking (demo date 2026-10-26), case summaries, and the
  assistant (`/api/assistant`).
- `index.html`, `css/`, `js/`, `assets/`, `i18n/`: the site. 3D coin intro, questionnaire with live validation,
  cover breakdown and timeline, plan sandbox, what-ifs, advisors, plan library, glossary, and claims checklist.
  All libraries and fonts are bundled, with no CDN.
- `i18n/`: 12 languages (English, Hindi, Urdu (right to left), Marathi, Telugu, Malayalam, Tamil, Odia, Punjabi,
  Bengali, Kannada, Gujarati). Translations are drafts awaiting native review.
- `B2_Life_Insurance_Needs_Finder/`: the data pack. Its README is the source of truth for prices and rules.

## Run locally

```bash
pip install -r requirements-dev.txt
python -m uvicorn backend.api:app --port 8000
# open http://localhost:8000
```

Tests: `python -m pytest -q` (engine) and `node --test tests/` (front end).

## Deploy on Render

The repo includes `render.yaml`. In Render, choose **New → Blueprint** and pick this repository. Or create a
**Web Service** by hand:

- Runtime: Python, version 3.12 (`PYTHON_VERSION=3.12.10`)
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn backend.api:app --host 0.0.0.0 --port $PORT`
- Health check path: `/api/health`

### The assistant's model (optional)

Without a key, the assistant answers offline from the engine and the glossary, in all 12 languages.
To let it answer free-form questions and machine-translate long text, set one key in the service's environment:

| Key | Provider | Cost |
|---|---|---|
| `GEMINI_API_KEY` | Google Gemini (`gemini-2.5-flash`, retried once on `gemini-2.5-flash-lite` after a 404 or 429; change with `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL`) | Free tier, rate limited. Get a key at https://aistudio.google.com/apikey |
| `ANTHROPIC_API_KEY` | Claude (`claude-opus-5-5`; change with `SAFFRON_MODEL`) | Paid per use |

If both are set, Gemini is used; `SAFFRON_PROVIDER=claude` switches. When the free quota runs out, the
assistant drops back to offline answers until it resets. Google may use free-tier prompts and replies to
improve its products, and the assistant sends the visitor's journey summary (age, income, family) with each
question, so use a paid key for real customer data.

`/api/health` shows which is active (`model_provider`). Locally, the keys can also go in a `.env` file in the
project root (it is git-ignored; real environment variables win). The server log says which model it found at
startup (`[saffron] assistant model: ...`) and logs every Gemini error with its HTTP status and Google's
message (`[saffron.gemini] ...`), never the key.

Advisor bookings are kept in `state/bookings.json`. On Render's free plan the disk resets on each deploy or
restart, which suits a demo.
