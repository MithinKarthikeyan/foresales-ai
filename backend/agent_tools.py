import re

from sales_tools import (
    total_sales,
    category_sales,
    category_breakdown,
    best_sales_day,
    forecast_sales,
    average_daily_sales,
    worst_sales_day,
    sales_summary,
)


def get_available_tools():
    """Return the approved analytics tools."""
    return {
        "total_sales": total_sales,
        "category_sales": category_sales,
        "category_breakdown": category_breakdown,
        "best_sales_day": best_sales_day,
        "average_daily_sales": average_daily_sales,
        "worst_sales_day": worst_sales_day,
        "sales_summary": sales_summary,
        "forecast_sales": forecast_sales,
    }


def run_tool(tool_name, **kwargs):
    """Run an approved tool with validated arguments."""
    tools = get_available_tools()

    if tool_name not in tools:
        raise ValueError(f"Unknown analytics tool: {tool_name}")

    if tool_name == "forecast_sales":
        days = kwargs.get("days", 14)

        if not isinstance(days, int) or not 1 <= days <= 30:
            raise ValueError("Forecast days must be an integer from 1 to 30.")

    return tools[tool_name](**kwargs)


# Category names that are also everyday words ("top 5", "bottom 3", "data set")
# only count as categories when not used in that everyday sense.
AMBIGUOUS_CATEGORY_PATTERNS = {
    "top": r"\btops\b|\btop\b(?!\s*-?(?:\d|categor|sell|product|perform|day|one|five|ten|three))",
    "bottom": r"\bbottoms\b|\bbottom\b(?!\s*-?(?:\d|categor|sell|product|perform|day|one|five|ten|three))",
    "set": r"(?<!data )(?<!data)\bsets?\b",
}


def _has(q, *words):
    return any(word in q for word in words)


def find_categories(question, known_categories):
    """Return the known categories mentioned in the question."""
    q = question.lower()
    found = []

    for category in known_categories:
        name = category.lower()
        pattern = AMBIGUOUS_CATEGORY_PATTERNS.get(
            name, rf"\b{re.escape(name)}s?\b"
        )
        if re.search(pattern, q):
            found.append(category)

    return found


def parse_days(question, default=14):
    match = re.search(r"\b(\d+)\s*[- ]?\s*days?\b", question.lower())
    if match:
        return int(match.group(1))
    if "week" in question.lower():
        return 7
    return default


def parse_limit(question, default=None):
    match = re.search(r"\b(?:top|bottom|best|worst)\s+(\d+)\b", question.lower())
    return int(match.group(1)) if match else default


def detect_intents(question, known_categories=()):
    """Split a question into every analytics intent it contains, in order."""
    q = question.lower()
    intents = []
    mentioned = find_categories(q, known_categories)

    is_forecast = _has(q, "forecast", "predict", "projection", "next week", "upcoming")
    if is_forecast:
        intents.append({"name": "forecast", "days": parse_days(q)})

    is_summary = _has(q, "summary", "overview", "overall", "snapshot")
    if is_summary:
        intents.append({"name": "summary"})

    # Day-level questions about history (forecast questions are handled above).
    if not is_forecast and not is_summary:
        asks_total = _has(q, "total sales", "total revenue", "total amount", "total orders")
        # "total sales of kurta" is a category question, not the overall total.
        if not mentioned and (asks_total or (re.search(r"\btotal\b", q) and not _has(q, "categor"))):
            intents.append({"name": "total"})
        if _has(q, "average", "mean", "per day", "daily sales"):
            intents.append({"name": "average"})
        if re.search(r"\b(best|highest|peak|top|biggest)\b.*\bday\b", q):
            intents.append({"name": "best_day"})
        if re.search(r"\b(worst|lowest|weakest|slowest|least)\b.*\bday\b", q):
            intents.append({"name": "worst_day"})

    if mentioned:
        intents.append({"name": "category_detail", "categories": mentioned})

    asks_ranking = _has(q, "categor") and (
        not mentioned
        or _has(q, "all categor", "compare", "rank", "most", "best", "top", "least", "worst")
    )
    if asks_ranking:
        intents.append({
            "name": "category_ranking",
            "limit": parse_limit(q),
            "lowest_first": _has(q, "bottom", "least", "worst", "lowest", "weakest"),
        })

    return intents
