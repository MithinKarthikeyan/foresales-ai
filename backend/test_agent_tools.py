import unittest

import agent_tools
import ai_agent

CATEGORIES = ["Set", "kurta", "Top"]


def names(question):
    return [intent["name"] for intent in agent_tools.detect_intents(question, CATEGORIES)]


class ParseDaysTests(unittest.TestCase):
    def check(self, cases):
        for question, expected in cases.items():
            with self.subTest(question=question):
                self.assertEqual(agent_tools.parse_days(question), expected)

    def test_numeric_days_weeks_and_months(self):
        self.check({
            "forecast 10 days": 10,
            "forecast 2 weeks": 14,
            "predict the next 3 weeks": 21,
            "forecast 2 months": 60,
        })

    def test_word_numbers(self):
        self.check({
            "forecast one week": 7,
            "forecast two weeks": 14,
            "forecast three weeks": 21,
            "forecast a week": 7,
            "forecast for a month": 30,
        })

    def test_next_week_and_next_month(self):
        self.check({"forecast next week": 7, "forecast next month": 30})

    def test_default_when_no_length_is_given(self):
        self.check({"forecast sales": 14})


class ForecastLimitTests(unittest.TestCase):
    def test_more_than_30_days_shows_the_limit_message(self):
        for question in ["forecast 2 months", "forecast 45 days"]:
            with self.subTest(question=question):
                days = agent_tools.parse_days(question)
                self.assertGreater(days, 30)

                section = ai_agent.forecast_section({"name": "forecast", "days": days})
                self.assertIn("between 1 and 30", section["blocks"][0]["text"])

    def test_the_forecast_intent_carries_the_requested_days(self):
        intent = agent_tools.detect_intents("forecast 2 weeks", CATEGORIES)[0]
        self.assertEqual(intent, {"name": "forecast", "days": 14})


class WholeWordTests(unittest.TestCase):
    def test_meaning_is_not_the_mean(self):
        self.assertEqual(names("what is the meaning of life"), [])
        self.assertEqual(names("what does the word meaning imply"), [])

    def test_predictable_is_not_a_forecast(self):
        self.assertEqual(names("is this predictable"), [])

    def test_real_average_and_forecast_words_still_work(self):
        self.assertEqual(names("average daily sales"), ["average"])
        self.assertEqual(names("what is the mean"), ["average"])
        self.assertEqual(names("what is the average per day"), ["average"])
        self.assertEqual(names("forecast sales"), ["forecast"])
        self.assertEqual(names("what are the predictions"), ["forecast"])
        self.assertEqual(names("total sales"), ["total"])


class OrderValueTests(unittest.TestCase):
    def test_average_order_value_shows_the_total_sales_answer(self):
        self.assertEqual(names("what is the average order value"), ["total"])
        self.assertEqual(names("what is the AOV?"), ["total"])
        self.assertEqual(names("AOV"), ["total"])

    def test_average_daily_sales_is_still_found_alongside_it(self):
        self.assertEqual(names("average order value and average daily sales"), ["total", "average"])

    def test_a_category_order_value_stays_a_category_answer(self):
        self.assertEqual(names("average order value of kurta"), ["category_detail"])


if __name__ == "__main__":
    unittest.main()
