# BriefReady — Working MVP & Demo

Turn vague client chat and email requests into structured, editable project briefs—**without inventing assumptions**.

Built by **Team BYTEFORCE** for the **Code of Duty Hackathon** (Round 2: Working MVP & Demo).

## What’s Included

- **Side-by-side workspace:** Preserves the original pasted request alongside the structured review with interactive verbatim quote highlighting.
- **Confirmed / Unclear / Missing classification:** Separates explicit facts, vague wording (e.g., *modern*, *simple*, *ASAP*, *quickly*), and omitted decisions.
- **No-Fabrication Guardrail (`analyzer.py`):** Verifies every quoted phrase appears verbatim in the original request (case/whitespace/smart-quote normalized). Any unverified `Confirmed` quote is automatically downgraded to `Missing`.
- **AI API integration (`GPT-4o mini`):** Calls OpenAI Chat Completions with **strict JSON Schema output** purely server-side so API keys are never exposed to the browser.
- **Offline Demo Mode:** If `OPENAI_API_KEY` is not set, a clearly labeled local heuristic analyzer runs automatically so the demo works immediately out of the box.
- **Human oversight & inline editing:** Override any item's status, edit draft brief fields (unresolved items stay marked `To be confirmed`), manage the deliverables checklist, curate prioritized client questions, and copy everything in one click.

## Quick Start (Windows PowerShell)

```powershell
# 1. Activate the virtual environment
.\.venv\Scripts\Activate.ps1

# 2. (Optional) Configure OpenAI API key for live GPT-4o mini analysis
Copy-Item .env.example .env
# Edit .env and add your OPENAI_API_KEY=...

# 3. Run the Flask server
python app.py
```

Open **http://127.0.0.1:5000** in your browser.

If you are setting this up on a fresh machine:

```powershell
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
```

## Project Structure

```
.
├── app.py              # Flask backend routes (/, /api/health, /api/samples, /api/analyze)
├── analyzer.py         # OpenAI GPT-4o mini client, heuristic demo fallback & quote guardrail
├── samples.py          # Curated client chat/email samples (including the deck example)
├── templates/
│   └── index.html      # 5-step BriefReady interface
├── static/
│   ├── styles.css      # Dark editorial UI matching the pitch deck identity
│   └── app.js          # Quote tracing, inline editing, copy actions & toast feedback
├── requirements.txt
└── .env.example
```

## API Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/` | Serves the BriefReady landing page (animated with Framer Motion) |
| `GET` | `/demo` | Serves the working BriefReady MVP workspace |
| `GET` | `/api/health` | Returns server status and non-secret engine mode (`ai` vs `demo`) |
| `GET` | `/api/samples` | Returns curated sample client requests |
| `POST` | `/api/analyze` | Accepts `{ "text": "...", "mode": "auto" \| "ai" \| "demo" }` and returns verified items, highlights, draft brief, checklist, and prioritized questions |
