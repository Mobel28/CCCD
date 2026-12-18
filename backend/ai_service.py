import json
import logging
import os
import re
from typing import Any

from groq import APIError, Groq

logger = logging.getLogger(__name__)
MODEL = "llama-3.3-70b-versatile"


def _json_completion(system: str, payload: dict[str, Any]) -> dict[str, Any] | None:
    api_key = os.getenv("GROQ_API_KEY")
    if not api_key:
        return None
    try:
        response = Groq(api_key=api_key).chat.completions.create(
            model=MODEL,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": json.dumps(payload)},
            ],
            response_format={"type": "json_object"},
            temperature=0.2,
        )
        content = response.choices[0].message.content
        if not content:
            return None
        result = json.loads(content)
        return result if isinstance(result, dict) else None
    except APIError as error:
        logger.warning("Groq request failed; using local AI fallback: %s", error)
    except json.JSONDecodeError as error:
        logger.warning("Groq returned invalid JSON; using local AI fallback: %s", error)
    return None


def _tokens(value: Any) -> set[str]:
    return set(re.findall(r"[a-z0-9]+", str(value or "").lower()))


def _overlap(left: Any, right: Any) -> float:
    left_tokens, right_tokens = _tokens(left), _tokens(right)
    if not left_tokens or not right_tokens:
        return 0.0
    return len(left_tokens & right_tokens) / len(left_tokens | right_tokens)


def match_designs(request: dict[str, Any], designs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    result = _json_completion(
        "Match textile design candidates to the brief. Return JSON with a matches array; "
        "each item must contain library_design_id, integer score from 0 to 100, and a short reason. "
        "Do not invent candidate IDs.",
        {"request": request, "designs": designs},
    )
    if result and isinstance(result.get("matches"), list):
        valid_ids = {design["id"] for design in designs}
        matches = []
        for item in result["matches"]:
            if not isinstance(item, dict) or item.get("library_design_id") not in valid_ids:
                continue
            try:
                score = max(0, min(100, int(item.get("score", 0))))
            except (TypeError, ValueError):
                continue
            matches.append({
                "library_design_id": item["library_design_id"],
                "score": score,
                "reason": str(item.get("reason", "Related product specifications."))[:500],
            })
        if matches:
            return matches

    matches = []
    for design in designs:
        same_product = str(request.get("product_type", "")).lower() == str(design.get("product_type", "")).lower()
        score = 35 if same_product else 0
        score += round(25 * _overlap(request.get("fabric"), design.get("fabric")))
        score += round(15 * _overlap(request.get("colors"), design.get("colors")))
        score += round(15 * _overlap(request.get("pattern_style"), design.get("pattern_style")))
        brief = " ".join(str(request.get(key, "")) for key in ("title", "description", "product_type"))
        design_terms = " ".join(str(design.get(key, "")) for key in ("title", "tags", "product_type"))
        score += round(10 * _overlap(brief, design_terms))
        matches.append({
            "library_design_id": design["id"],
            "score": min(100, score),
            "reason": "Matched product type, fabric, colors, pattern, and brief keywords.",
        })
    return sorted(matches, key=lambda item: (-item["score"], item["library_design_id"]))


def validate_request(request: dict[str, Any]) -> dict[str, list[str]]:
    result = _json_completion(
        "Review a textile design request. Return JSON with checklist and ambiguities string arrays. "
        "Checklist should state product specifications for the designer; never ask for or reveal order quantity.",
        {"request": request},
    )
    if result and isinstance(result.get("checklist"), list):
        return {
            "checklist": [str(item) for item in result["checklist"] if item][:12],
            "ambiguities": [str(item) for item in result.get("ambiguities", []) if item][:12],
        }

    checklist = [
        f"Product: {request.get('product_type') or 'confirm product type'}",
        f"Fabric: {request.get('fabric') or 'confirm fabric'}",
        f"Colors: {request.get('colors') or 'confirm colors'}",
        f"Pattern/style: {request.get('pattern_style') or 'confirm pattern'}",
    ]
    if request.get("gsm"):
        checklist.insert(2, f"GSM: {request['gsm']}")
    ambiguities = []
    for key, label in (
        ("fabric", "Fabric"), ("colors", "Color palette"), ("pattern_style", "Pattern or style"),
    ):
        if not str(request.get(key) or "").strip():
            ambiguities.append(f"{label} is not specified.")
    if not request.get("gsm"):
        ambiguities.append("GSM is not specified; confirm it if relevant to this product.")
    return {"checklist": checklist, "ambiguities": ambiguities}


def draft_submission(
    request: dict[str, Any], message: str, answers: list[str],
) -> dict[str, Any]:
    result = _json_completion(
        "Help a textile designer turn their notes into a professional, editable design submission. "
        "Use only product specifications in the request; do not mention customer identity, order quantity, "
        "or invent specifications. If the notes are too brief and no answers were provided, ask one focused "
        "follow-up question and leave draft empty. Return JSON with draft, questions, assistant_mode, and notice.",
        {"request": request, "notes": message, "answers": answers},
    )
    if result and isinstance(result.get("draft"), str) and isinstance(result.get("questions", []), list):
        return {
            "draft": result["draft"][:5000],
            "questions": [str(item) for item in result.get("questions", []) if item][:3],
            "assistant_mode": "ai",
            "notice": str(result.get("notice", ""))[:500],
        }

    notes = message.strip()
    if len(notes.split()) < 8 and not answers:
        return {
            "draft": "",
            "questions": ["What visual detail or construction choice should make this design distinctive?"],
            "assistant_mode": "guided",
            "notice": "Guided drafting is active. Answer the follow-up to build a professional draft.",
        }
    product_details = [
        f"{label}: {request[key]}" for key, label in (
            ("product_type", "Product"), ("fabric", "fabric"), ("gsm", "GSM"),
            ("colors", "colors"), ("pattern_style", "pattern/style"),
        ) if request.get(key)
    ]
    answer_text = " ".join(answer.strip() for answer in answers if answer.strip())
    draft = f"Design direction: {notes}"
    if answer_text:
        draft += f" Additional direction: {answer_text}"
    if product_details:
        draft += " The design follows the specified " + ", ".join(product_details) + "."
    return {
        "draft": draft[:5000],
        "questions": [],
        "assistant_mode": "guided",
        "notice": "Review and edit this draft to make sure it accurately describes your design.",
    }


def validate_submission(
    request: dict[str, Any], checklist: list[str], message: str,
) -> dict[str, Any]:
    result = _json_completion(
        "Check whether a designer's submission addresses the provided product specifications. "
        "Return JSON with status (pass or fail), missing_items, and questions arrays. "
        "Never require or mention customer identity or order quantity.",
        {"request": request, "checklist": checklist, "submission": message},
    )
    if result and result.get("status") in ("pass", "fail") and isinstance(result.get("missing_items", []), list):
        return {
            "status": result["status"],
            "missing_items": [str(item) for item in result.get("missing_items", [])][:12],
            "questions": [str(item) for item in result.get("questions", [])][:12],
        }

    text = message.lower()
    missing = []
    for key, label in (
        ("fabric", "fabric"), ("colors", "colors"), ("pattern_style", "pattern/style"),
    ):
        value = str(request.get(key) or "").strip()
        if value and not any(token in text for token in _tokens(value)):
            missing.append(f"Address the specified {label}: {value}.")
    gsm = request.get("gsm")
    if gsm and str(gsm) not in text:
        missing.append(f"Address the specified GSM: {gsm}.")
    if len(message.split()) < 8:
        missing.append("Add more detail about how the design meets the product specifications.")
    questions = [f"How will the design address this requirement: {item}" for item in missing[:3]]
    return {"status": "fail" if missing else "pass", "missing_items": missing, "questions": questions}


def generate_insights(stats: dict[str, Any]) -> str:
    result = _json_completion(
        "Summarize textile design operations metrics concisely. Return JSON with a summary string. "
        "Use only the supplied aggregate metrics; do not invent facts.",
        {"stats": stats},
    )
    if result and isinstance(result.get("summary"), str) and result["summary"].strip():
        return result["summary"].strip()[:1500]
    return (
        f"There are {stats.get('total_requests', 0)} requests, with "
        f"{stats.get('completed', 0)} completed and {stats.get('in_progress', 0)} in progress. "
        f"{stats.get('saved_percent', 0)}% were resolved through existing-design reuse. "
        f"Average turnaround for completed work is {stats.get('average_turnaround_days', 0)} days."
    )
