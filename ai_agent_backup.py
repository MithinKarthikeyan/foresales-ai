from sales_tools import (
    total_sales,
    category_sales,
    best_sales_day,
    forecast_sales,
    average_daily_sales,
    worst_sales_day,
    sales_summary,
)
import torch
import pandas as pd
from transformers import AutoTokenizer, AutoModelForCausalLM

MODEL_NAME = "Qwen/Qwen2.5-0.5B-Instruct"

# Load Qwen once when this module is imported.
print("Loading ForeSales AI agent...")

tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)

model = AutoModelForCausalLM.from_pretrained(
    MODEL_NAME,
    dtype=torch.float32
)

if torch.xpu.is_available():
    DEVICE = "xpu"
    model = model.to(DEVICE)
    print("Qwen is running on Intel Arc GPU.")
else:
    DEVICE = "cpu"
    model = model.to(DEVICE)
    print("Intel GPU unavailable. Using CPU.")

model.eval()


def generate_answer(question: str) -> str:
    """Generate an answer to a user question."""

    messages = [
        {
            "role": "system",
            "content": (
                "You are the ForeSales AI assistant. "
                "You help users understand sales analytics and forecasts. "
                "Do not invent sales figures. If you are not given data, "
                "explain that you need the relevant sales results."
            )
        },
        {"role": "user", "content": question}
    ]

    inputs = tokenizer.apply_chat_template(
        messages,
        tokenize=True,
        add_generation_prompt=True,
        return_tensors="pt"
    )

    if hasattr(inputs, "input_ids"):
        inputs = inputs.input_ids

    inputs = inputs.to(DEVICE)

    with torch.no_grad():
        outputs = model.generate(
            input_ids=inputs,
            max_new_tokens=150,
            do_sample=False
        )

    answer = tokenizer.decode(
        outputs[0][inputs.shape[-1]:].to("cpu"),
        skip_special_tokens=True
    )

    return answer.strip()


def answer_sales_question(question: str) -> str:
    """Use Python tools for factual sales questions."""
    q = question.lower()
    
  
    # Handle sales forecast questions
    if any(word in q for word in [
        "forecast",
        "predicted sales",
        "highest predicted",
        "lowest predicted",
        "best forecast day",
        "worst forecast day",
    ]):
        import re

        days = 14
        match = re.search(r"\b(\d+)\s*[- ]?\s*days?\b", q)

        if match:
            days = int(match.group(1))

        if not 1 <= days <= 30:
            return "Please request a forecast between 1 and 30 days."

        try:
            result = forecast_sales(days)
            forecasts = result["forecast"]  

            
            if "total predicted sales" in q or "forecast total" in q:
                return (
                    f"Total predicted sales for the next {days} days: "
                    f"{result['total_predicted_sales']:,.2f}"
                )

    
            if not forecasts:
                return "No forecast predictions were returned."

            highest = max(
                forecasts,
                key=lambda item: item["predicted_sales"]
            )
            lowest = min(
                forecasts,
                key=lambda item: item["predicted_sales"]
            )

            if "highest predicted" in q or "best forecast day" in q:
                return (
                    f"Highest predicted sales day: {highest['date']} "
                    f"({highest['predicted_sales']:,.2f})"
                )

            if "lowest predicted" in q or "worst forecast day" in q:
                return (
                    f"Lowest predicted sales day: {lowest['date']} "
                    f"({lowest['predicted_sales']:,.2f})"
                )

            lines = [f"Sales forecast for the next {days} days:"]

            for item in forecasts:
                lines.append(
                    f"{item['date']}: "
                    f"{item['predicted_sales']:,.2f}"
                )

            lines.append(
                f"Total predicted sales: "
                f"{result['total_predicted_sales']:,.2f}"
            )

            lines.append(
                f"Highest predicted sales day: {highest['date']} "
                f"({highest['predicted_sales']:,.2f})"
            )

            return "\n".join(lines)

        except Exception as exc:
            return f"Could not generate forecast: {exc}"



    if "total sales" in q or "total revenue" in q:
        result = total_sales()
        return (
            f"Total eligible sales: {result['total_sales']:,.2f}. "
            f"Eligible records: {result['total_orders']:,}."
        )

    if "category" in q or "categories" in q:
        result = category_sales()
        top_category = max(result, key=result.get)
        return (
            f"Top category: {top_category}, "
            f"with sales of {result[top_category]:,.2f}."
        )

    if "best sales day" in q or "highest sales day" in q:
        result = best_sales_day()
        return (
            f"Best historical sales day: {result['date']}, "
            f"with sales of {result['sales']:,.2f}."
        )


    # Handle average daily sales questions
    if "average daily sales" in q or "daily average" in q:
        result = average_daily_sales()
        return (
            f"Average daily sales: "
            f"{result['average_daily_sales']:,.2f}."
        )

    # Handle lowest historical sales day questions
    if "worst sales day" in q or "lowest sales day" in q:
        result = worst_sales_day()
        return (
            f"Worst historical sales day: {result['date']}, "
            f"with sales of {result['sales']:,.2f}."
        )

    # Handle combined sales summary questions
    if "sales summary" in q or "overall summary" in q:
        result = sales_summary()
        return (
            f"Total sales: {result['total_sales']:,.2f}\n"
            f"Eligible records: {result['total_orders']:,}\n"
            f"Average daily sales: "
            f"{result['average_daily_sales']:,.2f}\n"
            f"Best sales day: {result['best_sales_day']['date']} "
            f"({result['best_sales_day']['sales']:,.2f})\n"
            f"Worst sales day: {result['worst_sales_day']['date']} "
            f"({result['worst_sales_day']['sales']:,.2f})"
        )

    # For general questions, use Qwen.
    return generate_answer(question)


if __name__ == "__main__":
    while True:
        question = input("\nAsk ForeSales (type 'exit' to quit): ")

        if question.strip().lower() == "exit":
            break

        if not question.strip():
            continue

        print("\nForeSales AI:", answer_sales_question(question))
