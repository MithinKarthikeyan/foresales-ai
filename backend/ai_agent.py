"""ForeSales AI agent.

Every answer is a list of sections. A section has a title, a source
("analytics" for numbers computed from the data, "ai" for Qwen text) and a
list of typed blocks:

    {"type": "metrics", "items": [{"label", "value", "format", "hint"?}]}
    {"type": "table", "columns": [{"key", "label", "format"}], "rows": [...]}
    {"type": "text", "text": "..."}

Formats are "money", "number", "percent", "date" or "text".
"""
from agent_tools import detect_intents, run_tool

MODEL_NAME = "Qwen/Qwen2.5-0.5B-Instruct"
MAX_NEW_TOKENS = 400

# Qwen is loaded on first use, so analytics questions never wait for it.
_llm = {"model": None, "tokenizer": None, "device": None}


def load_llm():
    if _llm["model"] is None:
        import torch
        from transformers import AutoTokenizer, AutoModelForCausalLM

        print("Loading ForeSales AI agent...")
        tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
        model = AutoModelForCausalLM.from_pretrained(MODEL_NAME, dtype=torch.float32)

        if torch.xpu.is_available():
            device = "xpu"
            print("Qwen is running on Intel Arc GPU.")
        else:
            device = "cpu"
            print("Intel GPU unavailable. Using CPU.")

        model = model.to(device)
        model.eval()
        _llm.update(model=model, tokenizer=tokenizer, device=device)

    return _llm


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


# -------------------------------------------------------------- Qwen

def build_data_context():
    """Short plain-text facts from the data, so Qwen does not invent numbers."""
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


def generate_answer(question: str) -> str:
    """Answer an open question with Qwen, grounded in the sales data."""
    import torch

    llm = load_llm()
    tokenizer, model, device = llm["tokenizer"], llm["model"], llm["device"]

    messages = [
        {
            "role": "system",
            "content": (
                "You are the ForeSales AI assistant for an online clothing store. "
                "Answer using only the sales data below. Never invent figures. "
                "If the data cannot answer the question, say so. "
                "Be concise: a one-sentence answer, then short bullet points if useful.\n\n"
                f"SALES DATA\n{build_data_context()}"
            ),
        },
        {"role": "user", "content": question},
    ]

    inputs = tokenizer.apply_chat_template(
        messages, tokenize=True, add_generation_prompt=True, return_tensors="pt"
    )
    if hasattr(inputs, "input_ids"):
        inputs = inputs.input_ids
    inputs = inputs.to(device)

    with torch.no_grad():
        outputs = model.generate(input_ids=inputs, max_new_tokens=MAX_NEW_TOKENS, do_sample=False)

    answer = tokenizer.decode(outputs[0][inputs.shape[-1]:].to("cpu"), skip_special_tokens=True)
    return answer.strip()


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

    # Use Qwen for questions not handled by an analytics tool.
    if not sections:
        sections.append(section("ForeSales AI", text_block(generate_answer(question)), source="ai"))

    return {"answer": sections_to_text(sections), "sections": sections}


if __name__ == "__main__":
    while True:
        question = input("\nAsk ForeSales (type 'exit' to quit): ")

        if question.strip().lower() == "exit":
            break

        if not question.strip():
            continue

        print("\nForeSales AI:\n" + answer_sales_question(question)["answer"])
