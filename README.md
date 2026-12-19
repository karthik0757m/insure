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

Without a key, the assistant answers offline from the engine and the glossary, in all 12 languages, including a
step-by-step walkthrough of the cover calculation. To let it answer free-form questions, set one or more keys in
the service's environment. It tries them in this order, and answers offline when all of them fail:

| Key | Provider | Cost |
|---|---|---|
| `GEMINI_API_KEY` | Google Gemini: `gemini-2.5-flash`, then `gemini-2.5-flash-lite` after a 404 or 429 (each model has its own free quota; change with `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL`) | Free tier, rate limited. https://aistudio.google.com/apikey |
| `GROQ_API_KEY` | Groq, `llama-3.3-70b-versatile`, then `llama-3.1-8b-instant` on a 413/429 (change with `GROQ_MODEL` and `GROQ_FALLBACK_MODEL`); sent a shorter catalogue to fit the free per-minute token limit | Free tier, rate limited. https://console.groq.com/keys |
| `ANTHROPIC_API_KEY` | Claude (`claude-opus-5-5`; change with `SAFFRON_MODEL`) | Paid per use |

`SAFFRON_PROVIDER=gemini|groq|claude` puts one first. Free-tier providers may use prompts and replies to improve
their products, and the assistant sends the visitor's journey summary (age, income, family) with each question,
so use a paid key for real customer data.

**Page translation never uses these keys.** Strings a language file is missing are translated with free Google
Translate (`deep-translator`, no key) and cached in `state/mt-cache/`; `SAFFRON_MT=off` turns that off. To bake
translations into the language files instead, run `python tools/build_all_i18n.py`.

`/api/health` shows the chain (`assistant_chain`) and the translation engine. Locally, the keys can also go in a
`.env` file in the project root (it is git-ignored; real environment variables win). The server log lists the
chain at startup (`[saffron] assistant: ...`) and logs every provider error with its HTTP status and message
(`[saffron.gemini] ...`, `[saffron.groq] ...`), never the key.

Advisor bookings are kept in `state/bookings.json`. On Render's free plan the disk resets on each deploy or
restart, which suits a demo.
