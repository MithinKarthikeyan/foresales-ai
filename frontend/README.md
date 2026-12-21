# Mithn Foresight Ledger

Implement exactly the screenshot and nothing else

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/17867a82-b6ca-4668-ba4b-cf954ff3e57f).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

The frontend reads sales data from the FastAPI backend at
`http://127.0.0.1:8000` by default. Start both processes from separate terminals:

```sh
# Terminal 1: backend
cd backend
python -m uvicorn main:app --reload --port 8000

# Terminal 2: frontendd
cd frontend
npm install
npm run dev
```

Put `eligible_sales.csv` and `daily_sales.csv` in `backend/data/`. Forecasting
also requires `forecast_model.joblib` and `feature_cols.json` in `backend/models/`.
The frontend accepts local backend origins on ports 8080 and 5173. To use another
backend URL, set `VITE_API_BASE_URL` before starting Vite or change the URL in
the app's Settings page.

Production builds use `https://foresales-api.onrender.com` by default. Set
`VITE_API_BASE_URL` to a different deployed backend URL when building the frontend.
