"""BriefReady Flask web application."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, render_template, request

from analyzer import EngineError, analyze_request, get_engine_status
from samples import SAMPLES

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
MAX_INPUT_CHARS = 8000

app = Flask(
    __name__,
    template_folder=str(BASE_DIR / "templates"),
    static_folder=str(BASE_DIR / "static"),
)


@app.get("/")
def landing():
    return render_template("landing.html", engine=get_engine_status())


@app.get("/demo")
def demo():
    return render_template("index.html", engine=get_engine_status(), samples=SAMPLES)


@app.get("/api/health")
def health():
    return jsonify({"status": "ok", **get_engine_status()})


@app.get("/api/samples")
def samples():
    return jsonify({"samples": SAMPLES})


@app.post("/api/analyze")
def analyze():
    payload = request.get_json(silent=True) or {}
    text = str(payload.get("text", "")).strip()
    requested_mode = str(payload.get("mode", "auto")).strip().lower()
    if requested_mode not in ("auto", "ai", "demo"):
        requested_mode = "auto"

    if not text:
        return (
            jsonify(
                {
                    "error": "Please paste a client chat or email request before analyzing.",
                    "code": "empty_input",
                }
            ),
            400,
        )

    if len(text) > MAX_INPUT_CHARS:
        return (
            jsonify(
                {
                    "error": f"Request is too long ({len(text):,} characters). Please keep it under {MAX_INPUT_CHARS:,} characters.",
                    "code": "input_too_long",
                }
            ),
            400,
        )

    try:
        result = analyze_request(text, requested_mode=requested_mode)
    except EngineError as exc:
        return (
            jsonify(
                {
                    "error": exc.message,
                    "code": exc.code,
                    "can_fallback_demo": True,
                }
            ),
            exc.status_code,
        )

    return jsonify(result)


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    debug = os.getenv("FLASK_DEBUG", "0") == "1"
    print(f"\nBriefReady running at http://127.0.0.1:{port}")
    status = get_engine_status()
    if status["ai_configured"]:
        print(f"Engine: Live {status['provider'].capitalize()} ({status['model']})")
    else:
        print("Engine: Demo mode (set GEMINI_API_KEY or OPENAI_API_KEY in .env for live AI)")
    app.run(host="127.0.0.1", port=port, debug=debug)
