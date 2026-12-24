"""ForeSales AI agent.

Every answer is a list of sections. A section has a title, a source
("analytics" for numbers computed from the data, "ai" for Gemini text) and a
list of typed blocks:

    {"type": "metrics", "items": [{"label", "value", "format", "hint"?}]}
    {"type": "table", "columns": [{"key", "label", "format"}], "rows": [...]}
    {"type": "text", "text": "..."}

Formats are "money", "number", "percent", "date" or "text".
"""
import os
import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from pathlib import Path

from agent_tools import detect_intents, run_tool


def load_project_env():
    env_path = Path(__file__).resolve().parent.parent / ".env"
    if not env_path.exists():
        return

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip("\"'"))


load_project_env()
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY", "")
GOOGLE_MODEL = os.getenv("GOOGLE_MODEL", "gemini-3.5-flash-lite")
# Tried in order if the main model is retired or unavailable (HTTP 404).
GOOGLE_FALLBACK_MODELS = [
    m.strip() for m in os.getenv("GOOGLE_FALLBACK_MODELS", "gemini-3.5-flash").split(",") if m.strip()
]
MAX_NEW_TOKENS = 400


# ---------------------------------------------------------------- blocks

def metric(label, value, fmt="money", hint=None):
    item = {"label": label, "value": value, "format": fmt}
    if hint is not None:
        item["hint"] = hint
    return item


def metrics_block(*items):
    return {"type": "metrics", "items": list(items)}


def table_block(columns, rows):
    return {
        "type": "table",
        "columns": [{"key": k, "label": l, "format": f} for k, l, f in columns],
        "rows": rows,
    }


def text_block(text):
    return {"type": "text", "text": text}


def section(title, *blocks, source="analytics"):
    return {"title": title, "source": source, "blocks": list(blocks)}


# ------------------------------------------------------ section builders

def total_section(intent):
    result = run_tool("total_sales")
    return section(
        "Total sales",
        metrics_block(
            metric("Total sales", result["total_sales"]),
            metric("Orders", result["total_orders"], "number"),
            metric("Avg order value", round(result["total_sales"] / result["total_orders"], 2)),
        ),
    )


def average_section(intent):
    result = run_tool("average_daily_sales")
    return section(
        "Average daily sales",
        metrics_block(metric("Average per day", result["average_daily_sales"])),
    )


def best_day_section(intent):
    result = run_tool("best_sales_day")
    return section(
        "Best sales day",
        metrics_block(
            metric("Date", result["date"], "date"),
            metric("Sales", result["sales"]),
        ),
    )


def worst_day_section(intent):
    result = run_tool("worst_sales_day")
    return section(
        "Worst sales day",
        metrics_block(
            metric("Date", result["date"], "date"),
            metric("Sales", result["sales"]),
        ),
        text_block("The first and last days in the data may be partial days."),
    )


def summary_section(intent):
    result = run_tool("sales_summary")
    period = result["date_range"]
    return section(
        "Sales summary",
        metrics_block(
            metric("Total sales", result["total_sales"]),
            metric("Orders", result["total_orders"], "number"),
            metric("Average per day", result["average_daily_sales"]),
            metric("Best day", result["best_sales_day"]["sales"], hint=result["best_sales_day"]["date"]),
            metric("Worst day", result["worst_sales_day"]["sales"], hint=result["worst_sales_day"]["date"]),
            metric("Days of data", period["days"], "number", hint=f"{period['start']} to {period['end']}"),
        ),
    )


CATEGORY_COLUMNS = [
    ("rank", "#", "number"),
    ("category", "Category", "text"),
    ("sales", "Sales", "money"),
    ("share", "Share", "percent"),
    ("orders", "Orders", "number"),
    ("units", "Units", "number"),
]


def category_ranking_section(intent):
    rows = run_tool("category_breakdown")
    limit = intent.get("limit")
    lowest_first = intent.get("lowest_first")

    shown = rows[::-1] if lowest_first else rows
    if limit:
        shown = shown[:limit]
        title = f"{'Bottom' if lowest_first else 'Top'} {limit} categories"
    else:
        title = "Sales by category"

    if lowest_first:
        note = f"{rows[-1]['category']} is the smallest category, with {rows[-1]['share']:.2f}% of revenue."
    else:
        note = f"{rows[0]['category']} leads with {rows[0]['share']:.1f}% of revenue across {len(rows)} categories."

    return section(title, table_block(CATEGORY_COLUMNS, shown), text_block(note))


def category_detail_section(intent):
    rows = {row["category"]: row for row in run_tool("category_breakdown")}
    blocks = []

    for name in intent["categories"]:
        row = rows[name]
        blocks.append(metrics_block(
            metric(f"{name} sales", row["sales"]),
            metric("Share of revenue", row["share"], "percent"),
            metric("Rank", f"#{row['rank']} of {len(rows)}", "text"),
            metric("Orders", row["orders"], "number"),
            metric("Units sold", row["units"], "number"),
            metric("Avg order value", round(row["sales"] / row["orders"], 2)),
        ))

    title = "Category details" if len(blocks) > 1 else f"{intent['categories'][0]} performance"
    return section(title, *blocks)


def forecast_section(intent):
    days = intent["days"]
    if not 1 <= days <= 30:
        return section("Sales forecast", text_block("Please request a forecast between 1 and 30 days."))

    result = run_tool("forecast_sales", days=days)
    rows = result["forecast"]
    if not rows:
        return section("Sales forecast", text_block("No forecast predictions were returned."))

    highest = max(rows, key=lambda r: r["predicted_sales"])
    lowest = min(rows, key=lambda r: r["predicted_sales"])

    return section(
        f"{days}-day sales forecast",
        metrics_block(
            metric("Total predicted", result["total_predicted_sales"]),
            metric("Average per day", round(result["total_predicted_sales"] / len(rows), 2)),
            metric("Highest day", highest["predicted_sales"], hint=highest["date"]),
            metric("Lowest day", lowest["predicted_sales"], hint=lowest["date"]),
        ),
        table_block(
            [("date", "Date", "date"), ("predicted_sales", "Predicted sales", "money")],
            rows,
        ),
        text_block(
            f"Forecast starts on {rows[0]['date']}, the day after the data ends. "
            "Each day builds on the previous prediction, so later days are less certain."
        ),
    )


BUILDERS = {
    "forecast": forecast_section,
    "summary": summary_section,
    "total": total_section,
    "average": average_section,
    "best_day": best_day_section,
    "worst_day": worst_day_section,
    "category_detail": category_detail_section,
    "category_ranking": category_ranking_section,
}


# ---------------------------------------------------------------- Gemini

def build_data_context():
    """Short plain-text facts from the data, so Gemini does not invent numbers."""
    try:
        summary = run_tool("sales_summary")
        categories = run_tool("category_breakdown")
    except Exception:
        return "No sales data is available."

    period = summary["date_range"]
    lines = [
        f"Period: {period['start']} to {period['end']} ({period['days']} days). Currency: INR.",
        f"Total sales: {summary['total_sales']:,.2f} from {summary['total_orders']:,} orders.",
        f"Average daily sales: {summary['average_daily_sales']:,.2f}.",
        f"Best day: {summary['best_sales_day']['date']} ({summary['best_sales_day']['sales']:,.2f}).",
        f"Worst day: {summary['worst_sales_day']['date']} ({summary['worst_sales_day']['sales']:,.2f}).",
        "Sales by category:",
    ]
    lines += [
        f"- {c['category']}: {c['sales']:,.2f} ({c['share']}% share, {c['orders']:,} orders)"
        for c in categories
    ]
    return "\n".join(lines)


GEMINI_TOOLS = [
    {
        "name": "sales_summary",
        "description": "Get overall total sales, total orders, average daily sales, best/worst day, and date range.",
        "parameters": {"type": "OBJECT", "properties": {}},
    },
    {
        "name": "category_breakdown",
        "description": "Get revenue, percentage share, rank, orders, and units sold for every product category.",
        "parameters": {"type": "OBJECT", "properties": {}},
    },
    {
        "name": "forecast_sales",
        "description": "Forecast daily sales for the next 1 to 30 days.",
        "parameters": {
            "type": "OBJECT",
            "properties": {
                "days": {
                    "type": "INTEGER",
                    "description": "Number of days to forecast (1 to 30).",
                }
            },
            "required": ["days"],
        },
    },
]


def _call_gemini(payload: dict) -> dict:
    """Call Gemini with model fallback on HTTP 404."""
    models = [GOOGLE_MODEL] + [m for m in GOOGLE_FALLBACK_MODELS if m != GOOGLE_MODEL]

    for i, model in enumerate(models):
        request = Request(
            f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "x-goog-api-key": GOOGLE_API_KEY,
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urlopen(request, timeout=60) as response:
                return json.loads(response.read().decode("utf-8"))
        except HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="replace")
            # A 404 means the model is gone: try the next one.
            if exc.code == 404 and i < len(models) - 1:
                continue
            raise RuntimeError(f"Google Gemini API returned HTTP {exc.code}: {detail}") from exc
        except URLError as exc:
            raise RuntimeError(f"Could not connect to Google Gemini API: {exc.reason}") from exc

    raise RuntimeError("No Gemini model was available.")


def _execute_tool_call(call: dict) -> dict:
    """Run one approved read-only analytics tool requested by Gemini."""
    name = call.get("name", "")
    args = call.get("args") or {}
    if not isinstance(args, dict):
        args = {}
    if name == "forecast_sales" and "days" in args:
        try:
            args = {**args, "days": int(args["days"])}
        except (TypeError, ValueError):
            pass
    try:
        return {"result": run_tool(name, **args)}
    except Exception as exc:
        return {"error": str(exc)}


def generate_answer(question: str) -> str:
    """Answer an open question with Gemini, grounded in tools and sales data."""
    if not GOOGLE_API_KEY:
        raise RuntimeError("GOOGLE_API_KEY is not configured.")

    contents = [{"role": "user", "parts": [{"text": question}]}]
    base_payload = {
        "systemInstruction": {
            "parts": [{
                "text": (
                    "You are the ForeSales AI assistant for an online clothing store. "
                    "Answer using only the sales data below or the analytics tools. Never invent figures. "
                    "If the data cannot answer the question, say so. "
                    "Be concise: a one-sentence answer, then short bullet points if useful.\n\n"
                    f"SALES DATA\n{build_data_context()}"
                )
            }]
        },
        "tools": [{"functionDeclarations": GEMINI_TOOLS}],
        "generationConfig": {
            "maxOutputTokens": MAX_NEW_TOKENS,
            "temperature": 0,
        },
    }

    for _ in range(3):
        result = _call_gemini({**base_payload, "contents": contents})
        try:
            content = result["candidates"][0]["content"]
            parts = content["parts"]
        except (KeyError, IndexError, TypeError, AttributeError) as exc:
            raise RuntimeError("Google Gemini API returned an unexpected response.") from exc

        tool_calls = [p["functionCall"] for p in parts if isinstance(p, dict) and "functionCall" in p]
        if not tool_calls:
            texts = [p["text"].strip() for p in parts if isinstance(p, dict) and p.get("text")]
            if texts:
                return "\n".join(texts)
            raise RuntimeError("Google Gemini API returned an unexpected response.")

        contents.append({"role": "model", "parts": parts})
        contents.append({
            "role": "user",
            "parts": [
                {
                    "functionResponse": {
                        "name": call.get("name", ""),
                        "response": _execute_tool_call(call),
                    }
                }
                for call in tool_calls
            ],
        })

    raise RuntimeError("Google Gemini API exceeded maximum tool call rounds.")


# ------------------------------------------------------------ answers

def format_value(value, fmt):
    if fmt == "money" and isinstance(value, (int, float)):
        return f"₹{value:,.2f}"
    if fmt == "number" and isinstance(value, (int, float)):
        return f"{value:,}"
    if fmt == "percent" and isinstance(value, (int, float)):
        return f"{value:.2f}%"
    return str(value)


def sections_to_text(sections):
    """Plain-text version of the sections, for copying and older clients."""
    parts = []

    for sec in sections:
        lines = [sec["title"]]
        for block in sec["blocks"]:
            if block["type"] == "metrics":
                for item in block["items"]:
                    hint = f" ({item['hint']})" if item.get("hint") else ""
                    lines.append(f"- {item['label']}: {format_value(item['value'], item['format'])}{hint}")
            elif block["type"] == "table":
                cols = block["columns"]
                lines.append(" | ".join(c["label"] for c in cols))
                for row in block["rows"]:
                    lines.append(" | ".join(format_value(row[c["key"]], c["format"]) for c in cols))
            else:
                lines.append(block["text"])
        parts.append("\n".join(lines))

    return "\n\n".join(parts)


def known_categories():
    try:
        return list(run_tool("category_sales").keys())
    except Exception:
        return []


def answer_sales_question(question: str) -> dict:
    """Answer a question as structured sections plus a plain-text version."""
    intents = detect_intents(question, known_categories())
    sections = []

    for intent in intents:
        try:
            sections.append(BUILDERS[intent["name"]](intent))
        except Exception as exc:
            sections.append(section(
                intent["name"].replace("_", " ").capitalize(),
                text_block(f"Could not compute this: {exc}"),
                source="error",
            ))

    # Use Gemini for questions not handled by an analytics tool.
    if not sections:
        try:
            sections.append(section("ForeSales AI", text_block(generate_answer(question)), source="ai"))
        except Exception:
            sections.append(section(
                "ForeSales AI",
                text_block(
                    "The AI assistant is unavailable right now. You can still ask about "
                    "total sales, categories, trends or forecasts."
                ),
                source="error",
            ))

    return {"answer": sections_to_text(sections), "sections": sections}


if __name__ == "__main__":
    while True:
        question = input("\nAsk ForeSales (type 'exit' to quit): ")

        if question.strip().lower() == "exit":
            break

        if not question.strip():
            continue

        print("\nForeSales AI:\n" + answer_sales_question(question)["answer"])
