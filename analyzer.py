"""BriefReady analysis engine: OpenAI GPT-4o mini + quote-verification guardrail + heuristic demo mode."""

from __future__ import annotations

import json
import os
import re
import time
from dataclasses import dataclass
from typing import Any

from openai import APIConnectionError, APIError, AuthenticationError, BadRequestError, OpenAI, RateLimitError

TO_BE_CONFIRMED = "To be confirmed"

BRIEF_FIELDS: list[tuple[str, str]] = [
    ("project_summary", "Project Summary"),
    ("deliverables", "Explicit Deliverables"),
    ("features", "Features & Functionality"),
    ("target_audience", "Target Audience"),
    ("content_owner", "Content & Assets Owner"),
    ("timeline", "Timeline & Deadline"),
    ("budget", "Budget & Constraints"),
    ("tech_platform", "Platform / Technical Preferences"),
    ("definition_of_done", "Definition of Done"),
]

VALID_STATUSES = ("Confirmed", "Unclear", "Missing")
VALID_PRIORITIES = ("High", "Medium", "Low")

SYSTEM_PROMPT = """You are BriefReady, a strict project brief reviewer whose #1 rule is ZERO SILENT ASSUMPTIONS.

You analyze a single pasted client chat or email request and produce a structured, evidence-first review.

STRICT RULES:
1. NEVER invent, guess, or assume deliverables, page counts, features, deadlines, budgets, roles, or platforms that are not explicitly written in the user's message.
2. Every item MUST be classified into exactly one of three labels:
   - "Confirmed": Explicitly and concretely stated in the message (deliverables, specific features, page counts, concrete dates, budgets, named platforms, or stated responsibilities). MUST include an exact verbatim quote copied character-for-character from the message.
   - "Unclear": Subjective, vague, or ambiguous wording present in the message (e.g., "modern", "simple", "clean", "ASAP", "quickly", "soon", "affordable", "maybe", "outdated", "sleek", "professional", "small", "user-friendly", "converts well", "a few"). MUST include an exact verbatim quote copied character-for-character from the message AND a plain-language clarifying question.
   - "Missing": Important project decisions NOT mentioned in the message (e.g., page/screen count, specific features/interactions, who supplies copy/images/assets, exact deadline/launch date, budget range, definition of done / approval criteria, target audience, hosting/domain/platform preferences). Leave "quote" as "" (empty string) and provide a plain-language clarifying question.
3. All quotes MUST be exact contiguous substrings from the original message (never paraphrase, never add ellipses "...").
4. Keep descriptions concise and faithful to the source text. Do not smuggle assumptions into Confirmed statements.
5. In `draft_brief`, every field that is NOT explicitly confirmed in the request MUST be set strictly to "To be confirmed". If partially stated but vague, include only the confirmed fact and append " (To be confirmed: <what is missing>)" or use "To be confirmed" if no concrete fact exists.
6. In `checklist`, list only concrete deliverables explicitly named in the request, plus clearly marked "To be confirmed" placeholders for missing key decisions (maximum 8 items).
7. In `questions`, return a short, prioritized list (3 to 7 items) of plain-language questions a non-technical client can answer quickly. Prioritize blocking scope/deadline/content questions as "High".
"""

RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "additionalProperties": False,
    "required": ["items", "draft_brief", "checklist", "questions"],
    "properties": {
        "items": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": [
                    "status",
                    "category",
                    "title",
                    "detail",
                    "quote",
                    "question",
                    "priority",
                ],
                "properties": {
                    "status": {"type": "string", "enum": ["Confirmed", "Unclear", "Missing"]},
                    "category": {"type": "string"},
                    "title": {"type": "string"},
                    "detail": {"type": "string"},
                    "quote": {"type": "string"},
                    "question": {"type": "string"},
                    "priority": {"type": "string", "enum": ["High", "Medium", "Low"]},
                },
            },
        },
        "draft_brief": {
            "type": "object",
            "additionalProperties": False,
            "required": [k for k, _ in BRIEF_FIELDS],
            "properties": {k: {"type": "string"} for k, _ in BRIEF_FIELDS},
        },
        "checklist": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["text", "status"],
                "properties": {
                    "text": {"type": "string"},
                    "status": {"type": "string", "enum": ["Confirmed", "Unclear", "Missing"]},
                },
            },
        },
        "questions": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["priority", "source", "question", "why"],
                "properties": {
                    "priority": {"type": "string", "enum": ["High", "Medium", "Low"]},
                    "source": {"type": "string", "enum": ["Unclear", "Missing"]},
                    "question": {"type": "string"},
                    "why": {"type": "string"},
                },
            },
        },
    },
}


@dataclass
class EngineError(Exception):
    message: str
    status_code: int = 502
    code: str = "ai_error"


GEMINI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_OPENAI_MODEL = "gpt-4o-mini"


def _resolve_provider() -> dict[str, Any]:
    """Select active AI provider from server-side environment variables."""
    preferred = os.getenv("AI_PROVIDER", "").strip().lower()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    openai_key = os.getenv("OPENAI_API_KEY", "").strip()

    use_gemini = (preferred == "gemini" and bool(gemini_key)) or (
        preferred != "openai" and bool(gemini_key)
    )
    if use_gemini:
        return {
            "provider": "gemini",
            "label": "Gemini",
            "api_key": gemini_key,
            "base_url": GEMINI_BASE_URL,
            "model": os.getenv("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL,
        }
    if openai_key:
        return {
            "provider": "openai",
            "label": "OpenAI",
            "api_key": openai_key,
            "base_url": None,
            "model": os.getenv("OPENAI_MODEL", DEFAULT_OPENAI_MODEL).strip() or DEFAULT_OPENAI_MODEL,
        }
    return {
        "provider": "demo",
        "label": "Demo",
        "api_key": "",
        "base_url": None,
        "model": DEFAULT_GEMINI_MODEL,
    }


def get_engine_status() -> dict[str, Any]:
    """Return non-secret configuration status for the UI badge."""
    cfg = _resolve_provider()
    configured = cfg["provider"] != "demo"
    return {
        "ai_configured": configured,
        "provider": cfg["provider"],
        "model": cfg["model"],
        "default_mode": "ai" if configured else "demo",
    }


def _normalize_char(ch: str) -> str:
    if ch in ("\u2018", "\u2019", "\u02bc"):
        return "'"
    if ch in ("\u201c", "\u201d"):
        return '"'
    if ch in ("\u2013", "\u2014"):
        return "-"
    return ch.lower()


def _normalize_with_map(text: str) -> tuple[str, list[int]]:
    """Lowercase, unify smart quotes, and collapse whitespace while keeping original char offsets."""
    norm_chars: list[str] = []
    index_map: list[int] = []
    prev_space = False
    for idx, ch in enumerate(text):
        mapped = _normalize_char(ch)
        if mapped.isspace():
            if not prev_space and norm_chars:
                norm_chars.append(" ")
                index_map.append(idx)
            prev_space = True
        else:
            norm_chars.append(mapped)
            index_map.append(idx)
            prev_space = False
    if norm_chars and norm_chars[-1] == " ":
        norm_chars.pop()
        index_map.pop()
    return "".join(norm_chars), index_map


def find_exact_quote_span(source: str, quote: str) -> tuple[int, int, str] | None:
    """Find a quote in `source`, tolerating only casing, smart-quotes, and whitespace differences."""
    cleaned = quote.strip().strip('"\'\u201c\u201d\u2018\u2019')
    if not cleaned:
        return None

    # 1. Exact substring match
    pos = source.find(cleaned)
    if pos != -1:
        return pos, pos + len(cleaned), source[pos : pos + len(cleaned)]

    # 2. Case-insensitive direct match
    pos = source.lower().find(cleaned.lower())
    if pos != -1:
        return pos, pos + len(cleaned), source[pos : pos + len(cleaned)]

    # 3. Normalized whitespace / smart-quote match mapped back to original indices
    norm_src, idx_map = _normalize_with_map(source)
    norm_q, _ = _normalize_with_map(cleaned)
    if not norm_q:
        return None
    pos = norm_src.find(norm_q)
    if pos == -1:
        return None

    start = idx_map[pos]
    last_norm_idx = pos + len(norm_q) - 1
    end = idx_map[last_norm_idx] + 1
    return start, end, source[start:end]


def _build_non_overlapping_highlights(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Produce sorted, non-overlapping highlight spans from verified items."""
    candidates: list[dict[str, Any]] = []
    for item in items:
        if item.get("quote_verified") and item.get("span"):
            start, end = item["span"]
            candidates.append(
                {
                    "id": item["id"],
                    "status": item["status"],
                    "start": start,
                    "end": end,
                    "quote": item["quote"],
                    "length": end - start,
                }
            )
    # Prefer Unclear highlights on exact overlap (amber stands out nicely), otherwise earlier/shorter
    candidates.sort(key=lambda c: (c["start"], 0 if c["status"] == "Unclear" else 1, c["length"]))

    accepted: list[dict[str, Any]] = []
    for cand in candidates:
        overlaps = any(
            not (cand["end"] <= prev["start"] or cand["start"] >= prev["end"]) for prev in accepted
        )
        if not overlaps:
            accepted.append({k: cand[k] for k in ("id", "status", "start", "end", "quote")})

    accepted.sort(key=lambda c: c["start"])
    return accepted


def verify_and_sanitize(source_text: str, raw: dict[str, Any], mode: str, model_label: str) -> dict[str, Any]:
    """Enforce the No-Fabrication Guardrail on every item, brief field, checklist row, and question."""
    raw_items = raw.get("items") if isinstance(raw.get("items"), list) else []
    items: list[dict[str, Any]] = []
    verified_quotes = 0
    total_quoted = 0
    downgraded_count = 0

    for idx, entry in enumerate(raw_items, start=1):
        if not isinstance(entry, dict):
            continue
        status = str(entry.get("status", "Missing")).strip()
        if status not in VALID_STATUSES:
            status = "Missing"

        category = str(entry.get("category", "Scope")).strip() or "Scope"
        title = str(entry.get("title", "Untitled item")).strip() or "Untitled item"
        detail = str(entry.get("detail", "")).strip()
        raw_quote = str(entry.get("quote", "")).strip()
        question = str(entry.get("question", "")).strip()
        priority = str(entry.get("priority", "Medium")).strip()
        if priority not in VALID_PRIORITIES:
            priority = "Medium"

        item_id = f"item-{idx}"
        quote_verified = False
        exact_quote = ""
        span: list[int] | None = None
        guardrail_note = ""

        if status in ("Confirmed", "Unclear"):
            total_quoted += 1
            match = find_exact_quote_span(source_text, raw_quote) if raw_quote else None
            if match:
                start, end, exact_text = match
                exact_quote = exact_text
                span = [start, end]
                quote_verified = True
                verified_quotes += 1
            else:
                # Zero-fabrication guardrail: never show an unverified quote as Confirmed
                downgraded_count += 1
                if status == "Confirmed":
                    status = "Missing"
                    guardrail_note = (
                        "Downgraded to Missing: the cited phrase did not appear verbatim in the source text."
                    )
                    if not question:
                        question = f"Please confirm: {title.lower()}."
                else:
                    guardrail_note = "Original phrase could not be matched verbatim; please verify manually."
        else:
            exact_quote = ""
            quote_verified = False

        items.append(
            {
                "id": item_id,
                "status": status,
                "category": category,
                "title": title,
                "detail": detail,
                "quote": exact_quote,
                "quote_verified": quote_verified,
                "span": span,
                "question": question,
                "priority": priority,
                "guardrail_note": guardrail_note,
            }
        )

    # Sort items: Confirmed first, then Unclear, then Missing (keeps UI scannable)
    status_order = {"Confirmed": 0, "Unclear": 1, "Missing": 2}
    items.sort(key=lambda i: (status_order[i["status"]], 0 if i["priority"] == "High" else 1 if i["priority"] == "Medium" else 2))

    # Normalize draft brief — never allow blank fields
    raw_brief = raw.get("draft_brief") if isinstance(raw.get("draft_brief"), dict) else {}
    draft_brief: list[dict[str, Any]] = []
    for key, label in BRIEF_FIELDS:
        val = str(raw_brief.get(key, "")).strip()
        if not val or val.lower() in ("n/a", "none", "unknown", "tbd", "tbc"):
            val = TO_BE_CONFIRMED
        is_tbc = TO_BE_CONFIRMED.lower() in val.lower()
        draft_brief.append(
            {
                "key": key,
                "label": label,
                "value": val,
                "is_tbc": is_tbc,
            }
        )

    # Normalize checklist
    raw_checklist = raw.get("checklist") if isinstance(raw.get("checklist"), list) else []
    checklist: list[dict[str, Any]] = []
    for idx, row in enumerate(raw_checklist, start=1):
        if not isinstance(row, dict):
            continue
        text = str(row.get("text", "")).strip()
        if not text:
            continue
        row_status = str(row.get("status", "Missing")).strip()
        if row_status not in VALID_STATUSES:
            row_status = "Missing"
        checklist.append(
            {
                "id": f"chk-{idx}",
                "text": text,
                "status": row_status,
                "done": False,
            }
        )

    # Normalize prioritized questions
    raw_questions = raw.get("questions") if isinstance(raw.get("questions"), list) else []
    questions: list[dict[str, Any]] = []
    seen_q: set[str] = set()
    for idx, q in enumerate(raw_questions, start=1):
        if not isinstance(q, dict):
            continue
        q_text = str(q.get("question", "")).strip()
        if not q_text or q_text.lower() in seen_q:
            continue
        seen_q.add(q_text.lower())
        prio = str(q.get("priority", "Medium")).strip()
        if prio not in VALID_PRIORITIES:
            prio = "Medium"
        src = str(q.get("source", "Missing")).strip()
        if src not in ("Unclear", "Missing"):
            src = "Missing"
        questions.append(
            {
                "id": f"q-{idx}",
                "priority": prio,
                "source": src,
                "question": q_text,
                "why": str(q.get("why", "")).strip(),
                "include": True,
            }
        )

    # Ensure every downgraded/missing item with a question has representation if list is sparse
    prio_rank = {"High": 0, "Medium": 1, "Low": 2}
    questions.sort(key=lambda q: (prio_rank[q["priority"]], 0 if q["source"] == "Missing" else 1))

    counts = {
        "confirmed": sum(1 for i in items if i["status"] == "Confirmed"),
        "unclear": sum(1 for i in items if i["status"] == "Unclear"),
        "missing": sum(1 for i in items if i["status"] == "Missing"),
    }

    return {
        "mode": mode,
        "model": model_label,
        "original_text": source_text,
        "counts": counts,
        "verification": {
            "verified_quotes": verified_quotes,
            "total_quoted": total_quoted,
            "downgraded_count": downgraded_count,
            "all_verified": downgraded_count == 0 and verified_quotes == total_quoted,
        },
        "highlights": _build_non_overlapping_highlights(items),
        "items": items,
        "draft_brief": draft_brief,
        "checklist": checklist,
        "questions": questions,
    }


def analyze_with_ai(source_text: str) -> dict[str, Any]:
    """Call configured AI provider (free Gemini API or OpenAI) and verify every quote verbatim."""
    cfg = _resolve_provider()
    if cfg["provider"] == "demo":
        raise EngineError(
            "No AI API key is configured. Add GEMINI_API_KEY (free) or OPENAI_API_KEY to .env.",
            status_code=400,
            code="missing_api_key",
        )

    provider_label = cfg["label"]
    model = cfg["model"]
    client_kwargs: dict[str, Any] = {"api_key": cfg["api_key"], "timeout": 45.0}
    if cfg["base_url"]:
        client_kwargs["base_url"] = cfg["base_url"]
    client = OpenAI(**client_kwargs)

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": (
                "Analyze the following pasted project request. Follow every rule strictly, "
                "return valid JSON matching the requested schema, and copy all quotes verbatim "
                "from the request.\n\n"
                f"<<<REQUEST>>>\n{source_text}\n<<<END REQUEST>>>"
            ),
        },
    ]

    try:
        response = None
        for attempt in range(2):
            try:
                try:
                    response = client.chat.completions.create(
                        model=model,
                        temperature=0.1,
                        messages=messages,
                        response_format={
                            "type": "json_schema",
                            "json_schema": {
                                "name": "brief_ready_review",
                                "strict": True,
                                "schema": RESPONSE_SCHEMA,
                            },
                        },
                    )
                except BadRequestError:
                    # Fallback to plain JSON object mode if an OpenAI-compatible endpoint rejects strict json_schema
                    response = client.chat.completions.create(
                        model=model,
                        temperature=0.1,
                        messages=messages,
                        response_format={"type": "json_object"},
                    )
                break
            except APIError as retry_exc:
                status = getattr(retry_exc, "status_code", None)
                if attempt == 0 and status in (500, 502, 503, 504):
                    time.sleep(1.5)
                    continue
                raise
    except AuthenticationError as exc:
        raise EngineError(
            f"Your {provider_label} API key was rejected. Check your .env file and restart the server.",
            status_code=401,
            code="auth_error",
        ) from exc
    except RateLimitError as exc:
        err_code = str(getattr(exc, "code", "") or "")
        err_type = str(getattr(exc, "type", "") or "")
        if "quota" in err_type or "credit" in err_code or "quota" in err_code:
            msg = f"This {provider_label} API key has no credits remaining. Use a free Gemini API key or Demo mode."
        else:
            msg = f"{provider_label} rate limit reached. Please wait a moment or try Demo mode."
        raise EngineError(msg, status_code=429, code="rate_limit") from exc
    except APIConnectionError as exc:
        raise EngineError(
            f"Could not reach the {provider_label} API. Check your internet connection or try Demo mode.",
            status_code=503,
            code="connection_error",
        ) from exc
    except APIError as exc:
        status = getattr(exc, "status_code", None)
        if status == 503:
            msg = f"{provider_label} is temporarily overloaded (503). Please click Review again in a moment or try Demo mode."
        else:
            msg = f"{provider_label} API error: {exc.message}"
        raise EngineError(msg, status_code=502, code="api_error") from exc

    content = (response.choices[0].message.content or "").strip()
    if content.startswith("```"):
        content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content, flags=re.IGNORECASE | re.DOTALL).strip()
    try:
        parsed = json.loads(content)
    except json.JSONDecodeError as exc:
        raise EngineError(
            f"{provider_label} returned an unreadable response. Please retry.",
            status_code=502,
            code="bad_json",
        ) from exc

    return verify_and_sanitize(source_text, parsed, mode="ai", model_label=model)


def analyze_with_openai(source_text: str) -> dict[str, Any]:
    """Backwards-compatible alias for analyze_with_ai."""
    return analyze_with_ai(source_text)


# ---------------------------------------------------------------------------
# Offline / Heuristic Demo Mode (runs ONLY when no API key is configured or user opts in)
# ---------------------------------------------------------------------------

_VAGUE_PATTERNS: list[tuple[str, str, str, str, str]] = [
    (r"\bmodern\b", "Style / Tone", "Vague visual direction: “modern”", "What does 'modern' mean to you? Share 2–3 example websites or visual styles you like.", "Medium"),
    (r"\bsimple\b", "Scope / UX", "Undefined simplicity: “simple”", "What should be kept minimal—design layout, number of pages, or features?", "Medium"),
    (r"\bclean\b", "Style / Tone", "Subjective aesthetic: “clean”", "Do you have brand colors, fonts, or reference sites that capture the clean look you want?", "Low"),
    (r"\bsleek\b", "Style / Tone", "Subjective aesthetic: “sleek”", "Are there 1–2 reference pages whose look and spacing feel sleek to you?", "Low"),
    (r"\bminimal(?:ist)?\b", "Style / Tone", "Subjective aesthetic: “minimal”", "Which elements are must-haves versus nice-to-haves we can leave out?", "Low"),
    (r"\boutdated\b", "Problem Framing", "Unspecified issue: “outdated”", "What specifically feels outdated on the current page—visuals, copy, layout, or speed?", "Medium"),
    (r"\bprofessional\b", "Style / Tone", "Subjective standard: “professional”", "What visual cues matter most to feel professional to your audience (typography, imagery, trust badges)?", "Low"),
    (r"\buser[- ]friendly\b", "UX / Usability", "Unmeasured goal: “user-friendly”", "Which key visitor action matters most (e.g., signing up, booking, contacting you)?", "Medium"),
    (r"\bquickly\b", "Timeline", "No concrete deadline: “quickly”", "What is your exact target launch date or deadline?", "High"),
    (r"\basap\b", "Timeline", "Urgent but undated: “ASAP”", "What specific date do you need this live, and is there a hard external event driving it?", "High"),
    (r"\bsoon\b", "Timeline", "No concrete deadline: “soon”", "What target date or week are you aiming to launch?", "High"),
    (r"\bfast\b", "Timeline / Performance", "Ambiguous target: “fast”", "Do you mean a fast delivery timeline, fast page load performance, or both?", "High"),
    (r"\baffordable\b", "Budget", "Unquantified budget: “affordable”", "What budget range feels comfortable for this phase of work?", "High"),
    (r"\bconverts?\s+well\b", "Success Metric", "Undefined goal: “converts well”", "What conversion action and target metric define success (e.g., booked calls per month)?", "Medium"),
    (r"\bmaybe\b[^.,;\n!?]*", "Scope", "Tentative scope mentioned", "Should this tentative idea be included in the initial scope, quoted separately, or deferred?", "Medium"),
    (r"\ba few\s+\w+", "Content / Assets", "Unquantified quantity: “a few”", "Roughly how many items will you provide, and by what date?", "Medium"),
    (r"\bnext\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month)\b", "Timeline", "Relative date used", "Please confirm the exact calendar date for this milestone.", "Medium"),
    (r"\bbefore our next promotion\b", "Timeline", "Undated milestone", "What is the exact start date of the upcoming promotion?", "High"),
]

_EXPLICIT_PATTERNS: list[tuple[str, str, str, str]] = [
    # Deliverables / Scope
    (r"\b\d+[- ]page\s+website\b(?:\s*\([^)]*\))?", "Deliverable", "Website with stated page count", "deliverables"),
    (r"\bredesign\s+(?:our|the|a)\s+[^.,;\n!?]+", "Deliverable", "Redesign deliverable stated", "deliverables"),
    (r"\blanding\s+page\b", "Deliverable", "Landing page requested", "deliverables"),
    (r"\bwebsite\b", "Deliverable", "Website deliverable requested", "deliverables"),
    (r"\bmobile\s+app\b", "Deliverable", "Mobile application requested", "deliverables"),
    # Features
    (r"\bshowcase\s+our\s+menu\b", "Feature", "Menu showcase requested", "features"),
    (r"\bcatering\s+inquiries\s+through\s+a\s+contact\s+form\b", "Feature", "Catering inquiry contact form", "features"),
    (r"\bcontact\s+form\b", "Feature", "Contact form requested", "features"),
    (r"\bbooking\s+calendar\s+link\b", "Feature", "Booking calendar link", "features"),
    (r"\bmobile[- ]friendly\s+design\b", "Constraint", "Mobile-friendly design requirement", "features"),
    (r"\bonline\s+ordering\b", "Feature", "Online ordering mentioned (verify phase)", "features"),
    (r"\bpricing\s+section\b", "Deliverable", "Pricing section included", "deliverables"),
    # Tech / Platform
    (r"\bbuilt\s+on\s+(?:wordpress|shopify|webflow|react|next\.js|squarespace|wix|figma)\b", "Platform", "Preferred platform specified", "tech_platform"),
    (r"\b(?:wordpress|shopify|webflow|react|next\.js|squarespace|wix)\b", "Platform", "Platform mentioned", "tech_platform"),
    # Dates / Budgets / Roles
    (r"\bby\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2}\b", "Timeline", "Target date specified", "timeline"),
    (r"\bin\s+\d+\s+(?:days?|weeks?|months?)\b", "Timeline", "Duration specified", "timeline"),
    (r"\bbudget\s+is\s+(?:around\s+)?[$₹€£]\s?[\d,]+(?:\.\d+)?\b", "Budget", "Approximate budget stated", "budget"),
    (r"[$₹€£]\s?[\d,]+(?:\.\d+)?", "Budget", "Budget figure mentioned", "budget"),
    (r"\b(?:i'll|i will|we'll|we will|our\s+(?:\w+\s+){1,3}will)\s+(?:send|supply|provide)\s+[^.,;\n!?]+", "Role / Content", "Client content responsibility stated", "content_owner"),
    (r"\bfor\s+(?:founder|client|team|stakeholder)\s+review\s+before\s+we\s+go\s+live\b", "Definition of Done", "Pre-launch review step stated", "definition_of_done"),
    (r"\bstaging\s+link\b", "Definition of Done", "Staging link requested for review", "definition_of_done"),
    (r"\bfor\s+my\s+[^.,;\n!?]+business\b", "Context", "Business context stated", "project_summary"),
    (r"\brun\s+a\s+small\s+bakery\b", "Context", "Business context stated", "project_summary"),
]


def _match_is_nested(span: tuple[int, int], existing: list[tuple[int, int]]) -> bool:
    s, e = span
    return any(es <= s and e <= ee for es, ee in existing)


def analyze_with_heuristics(source_text: str) -> dict[str, Any]:
    """Deterministic local demo analyzer so the MVP works immediately without an API key."""
    items: list[dict[str, Any]] = []
    used_explicit_spans: list[tuple[int, int]] = []
    brief_map: dict[str, list[str]] = {k: [] for k, _ in BRIEF_FIELDS}
    covered_fields: set[str] = set()

    # 1. Explicit facts (skip matches that are pure tentative "maybe ..." clauses for Confirmed)
    maybe_spans = [m.span() for m in re.finditer(r"\bmaybe\b[^.,;\n]*", source_text, flags=re.IGNORECASE)]
    for pattern, category, title, field_key in _EXPLICIT_PATTERNS:
        for match in re.finditer(pattern, source_text, flags=re.IGNORECASE):
            span = match.span()
            if _match_is_nested(span, used_explicit_spans):
                continue
            if _match_is_nested(span, maybe_spans):
                # Tentative feature -> treat as Unclear, never Confirmed
                continue
            exact = match.group(0).strip()
            used_explicit_spans.append(span)
            items.append(
                {
                    "status": "Confirmed",
                    "category": category,
                    "title": title,
                    "detail": f"Explicitly stated in request: “{exact}”.",
                    "quote": exact,
                    "question": "",
                    "priority": "Low",
                }
            )
            covered_fields.add(field_key)
            if exact not in brief_map[field_key]:
                brief_map[field_key].append(exact)

    # 2. Vague / Unclear wording
    seen_vague_spans: list[tuple[int, int]] = []
    questions: list[dict[str, Any]] = []
    for pattern, category, title, q_text, prio in _VAGUE_PATTERNS:
        match = re.search(pattern, source_text, flags=re.IGNORECASE)
        if not match:
            continue
        span = match.span()
        if _match_is_nested(span, seen_vague_spans):
            continue
        seen_vague_spans.append(span)
        exact = match.group(0).strip()
        items.append(
            {
                "status": "Unclear",
                "category": category,
                "title": title,
                "detail": f"Subjective or unquantified phrase needs clarification before scoping.",
                "quote": exact,
                "question": q_text,
                "priority": prio,
            }
        )
        questions.append(
            {
                "priority": prio,
                "source": "Unclear",
                "question": q_text,
                "why": f"Clarifies “{exact}”.",
            }
        )

    # 3. Missing core project decisions
    missing_checks: list[tuple[str, str, str, str, str, str]] = [
        (
            "deliverables_pages",
            "Scope",
            "Exact page / screen count not specified",
            "The request does not list how many pages, screens, or sections are required.",
            "How many pages (or sections) do you need, and what is the purpose of each?",
            "High",
        ),
        (
            "features",
            "Features",
            "Required features & functionality missing",
            "No concrete interactive features or integrations are confirmed yet.",
            "What must the site actually do (e.g., contact form, booking, payments, blog, CMS)?",
            "High",
        ),
        (
            "content_owner",
            "Responsibilities",
            "Content & asset ownership not stated",
            "It is unclear who will write the copy and supply photos, logos, or brand assets.",
            "Who will provide the final text, images, and logo—and when will they be ready?",
            "High",
        ),
        (
            "timeline",
            "Timeline",
            "Exact launch date / deadline missing",
            "No concrete calendar deadline is confirmed in the request.",
            "What is your target launch date or hard deadline?",
            "High",
        ),
        (
            "budget",
            "Budget",
            "Budget range not mentioned",
            "No budget or cost ceiling is shared to align scope and effort.",
            "What budget range are you planning for this project?",
            "Medium",
        ),
        (
            "definition_of_done",
            "Definition of Done",
            "Approval & launch criteria not defined",
            "It is unclear who signs off on the work and what counts as complete.",
            "Who gives final approval, and what defines 'done' (e.g., live launch, revisions included)?",
            "Medium",
        ),
        (
            "target_audience",
            "Audience",
            "Target audience not specified",
            "The request does not identify who the primary users or customers are.",
            "Who is the primary audience visiting this site, and what should they do first?",
            "Low",
        ),
        (
            "tech_platform",
            "Technical",
            "Platform, hosting & domain not specified",
            "No preference for CMS, tech stack, domain, or hosting is mentioned.",
            "Do you already have a domain/hosting or a preferred platform (e.g., WordPress, custom)?",
            "Low",
        ),
    ]

    has_page_count = bool(re.search(r"\b\d+[- ]?(?:page|screen|section)s?\b", source_text, flags=re.IGNORECASE)) or bool(
        re.search(r"\blanding\s+page\b|\bpricing\s+section\b", source_text, flags=re.IGNORECASE)
    )

    for key, category, title, detail, q_text, prio in missing_checks:
        is_covered = has_page_count if key == "deliverables_pages" else key in covered_fields
        # If content_owner only covers photos ("send a few photos"), still flag missing copy
        if key == "content_owner" and is_covered:
            content_str = " ".join(brief_map["content_owner"]).lower()
            if "copy" not in content_str and "text" not in content_str:
                items.append(
                    {
                        "status": "Missing",
                        "category": category,
                        "title": "Final website copy owner not confirmed",
                        "detail": "Assets/photos are mentioned, but responsibility for written text/copy is not confirmed.",
                        "quote": "",
                        "question": "Will you also provide the final written text/copy, or do you need copywriting included?",
                        "priority": "High",
                    }
                )
                questions.append(
                    {
                        "priority": "High",
                        "source": "Missing",
                        "question": "Will you also provide the final written text/copy, or do you need copywriting included?",
                        "why": "Avoids delays waiting on text before launch.",
                    }
                )
            continue

        if is_covered:
            continue

        items.append(
            {
                "status": "Missing",
                "category": category,
                "title": title,
                "detail": detail,
                "quote": "",
                "question": q_text,
                "priority": prio,
            }
        )
        questions.append(
            {
                "priority": prio,
                "source": "Missing",
                "question": q_text,
                "why": title,
            }
        )

    # 4. Draft brief strictly from confirmed items (zero invention)
    draft_brief: dict[str, str] = {}
    for key, _label in BRIEF_FIELDS:
        if key == "project_summary":
            if brief_map["deliverables"] or brief_map["project_summary"]:
                parts = brief_map["project_summary"] + brief_map["deliverables"]
                draft_brief[key] = "; ".join(parts)
            else:
                draft_brief[key] = TO_BE_CONFIRMED
        elif brief_map[key]:
            draft_brief[key] = "; ".join(brief_map[key])
        else:
            draft_brief[key] = TO_BE_CONFIRMED

    # 5. Checklist
    checklist: list[dict[str, str]] = []
    for d in brief_map["deliverables"][:4]:
        checklist.append({"text": d[0].upper() + d[1:], "status": "Confirmed"})
    for f in brief_map["features"][:3]:
        checklist.append({"text": f[0].upper() + f[1:], "status": "Confirmed"})
    if not has_page_count:
        checklist.append({"text": f"Exact page / section list ({TO_BE_CONFIRMED})", "status": "Missing"})
    if "content_owner" not in covered_fields:
        checklist.append({"text": f"Copy & media assets owner ({TO_BE_CONFIRMED})", "status": "Missing"})
    if "timeline" not in covered_fields:
        checklist.append({"text": f"Confirmed launch date ({TO_BE_CONFIRMED})", "status": "Missing"})
    if "definition_of_done" not in covered_fields:
        checklist.append({"text": f"Sign-off & launch criteria ({TO_BE_CONFIRMED})", "status": "Missing"})

    return verify_and_sanitize(
        source_text,
        {
            "items": items,
            "draft_brief": draft_brief,
            "checklist": checklist,
            "questions": questions[:7],
        },
        mode="demo",
        model_label="Offline Demo Analyzer",
    )


def analyze_request(source_text: str, requested_mode: str = "auto") -> dict[str, Any]:
    """Route to OpenAI GPT-4o mini or Offline Demo Analyzer."""
    status = get_engine_status()
    if requested_mode == "demo":
        return analyze_with_heuristics(source_text)
    if requested_mode == "ai":
        return analyze_with_openai(source_text)
    # auto
    if status["ai_configured"]:
        return analyze_with_openai(source_text)
    return analyze_with_heuristics(source_text)
