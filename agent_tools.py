
from sales_tools import (
    total_sales,
    category_sales,
    best_sales_day,
    forecast_sales,
    average_daily_sales,
    worst_sales_day,
    sales_summary,
)


def get_available_tools():
    """Return the analytics tools available to ForeSales."""
    return {
        "total_sales": total_sales,
        "category_sales": category_sales,
        "best_sales_day": best_sales_day,
        "average_daily_sales": average_daily_sales,
        "worst_sales_day": worst_sales_day,
        "sales_summary": sales_summary,
        "forecast_sales": forecast_sales,
    }


def run_tool(tool_name, **kwargs):
    """Run an approved analytics tool by name."""
    tools = get_available_tools()

    if tool_name not in tools:
        raise ValueError(f"Unknown analytics tool: {tool_name}")

    return tools[tool_name](**kwargs)
