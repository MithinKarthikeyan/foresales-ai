"""Rebuild the precomputed files the API serves from, so a small server never has to do the heavy work.

Run this from the backend folder after eligible_sales.csv, daily_sales.csv, the forecast model or
metrics.json change, then commit the files it writes:

    python build_cache.py

  data/eligible_sales.parquet   compact copy of eligible_sales.csv (store views, assistant tools)
  data/sales_aggregates.json    totals for /sales/summary, /sales/categories, /sales/category-weekly
  models/forecast_cache.json    the 30-day Amazon forecast, so /forecast does not load scikit-learn

The API still works if these are missing or out of date: it rebuilds or computes them on demand,
just with more memory and time.
"""
import main
import sales_data

if __name__ == "__main__":
    sales_data.build()
    lines = sales_data.lines()
    print(f"{sales_data.PARQUET_FILE.name}: {len(lines):,} lines, {sales_data.PARQUET_FILE.stat().st_size / 2**20:.1f} MB on disk, "
          f"{lines.memory_usage(deep=True).sum() / 2**20:.1f} MB in memory")
    print(f"{sales_data.AGG_FILE.name}: {sales_data.AGG_FILE.stat().st_size / 1024:.0f} KB")
    main.write_forecast_cache()
    print(f"{main.FORECAST_CACHE_FILE.name}: {main.FORECAST_CACHE_FILE.stat().st_size / 1024:.0f} KB")
