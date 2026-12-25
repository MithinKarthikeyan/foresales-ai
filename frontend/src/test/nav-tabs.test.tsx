import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { routeTree } from "@/routeTree.gen";

beforeAll(() => {
  if (typeof globalThis.ResizeObserver === "undefined") {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
  if (typeof globalThis.IntersectionObserver === "undefined") {
    globalThis.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof IntersectionObserver;
  }
});

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL | Request) => {
      const s = String(url);
      let body: unknown = {};
      if (s.includes("/auth/config")) body = { required: false, registration_open: false };
      else if (s.includes("/health")) body = { status: "healthy", checks: {} };
      else if (s.includes("/sales/category-weekly")) body = { weeks: [], complete_week: [], categories: [] };
      else if (s.includes("/model/leaderboard")) body = { dataset: "amazon", metric: "MAE", leaderboard: [] };
      else if (s.includes("/sales/summary")) body = { total_sales: 0, eligible_rows: 0, average_daily_sales: 0, daily_records: 0 };
      else if (s.includes("/sales/categories")) body = { categories: [] };
      else if (s.includes("/sales/trends")) body = { records: [] };
      else if (s.includes("/store/pulse")) body = { date: "2022-06-28", partial_days: [], orders: 634, revenue: 1000, units: 700, groups: { shipped: 1, delivered: 1, returned: 0, issue: 0 }, fulfilment: {}, daily: [], states: 10, all_orders: 1000, returned: 10 };
      else if (s.includes("/store/orders")) body = { rows: [], total: 0, offset: 0, limit: 50, counts: { all: 0, shipped: 0, delivered: 0, returned: 0, issue: 0 }, groups: {}, revenue: 0, range: { first: "2022-04-01", last: "2022-06-29" }, note: "" };
      else if (s.includes("/store/products")) body = { total: 0, all: 0, offset: 0, limit: 50, categories: [], quiet: { sizes: 0, styles: 0, examples: [] }, window: { recent_start: "2022-06-15", end: "2022-06-28", days: 14 }, weeks: [], rows: [], note: "" };
      else if (s.includes("/store/regions")) body = { total_revenue: 0, states: 0, rows: [], window: { recent_start: "2022-06-15", end: "2022-06-28", days: 14 } };
      else if (s.includes("/forecast")) body = { forecast: [], total_predicted_sales: 0 };
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
});

describe("Top navbar tab navigation", () => {
  it("switches URL and page content from /orders to every other top nav tab", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const history = createMemoryHistory({ initialEntries: ["/orders"] });
    const router = createRouter({ routeTree, history, context: { queryClient } });
    await router.load();

    render(<RouterProvider router={router} />);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "No dataset open" })).toBeInTheDocument();
    });
    expect(router.state.location.pathname).toBe("/orders");

    const targets = [
      { label: "Breakdown", path: "/products", heading: null },
      { label: "Forecast", path: "/predict", heading: null },
      { label: "AI Analyst", path: "/analyst", heading: null },
      { label: "Insights", path: "/insights", heading: null },
      { label: "Upload", path: "/", heading: "Upload your sales data and get instant insights" },
      { label: "Dashboard", path: "/dashboard", heading: null },
      { label: "Orders", path: "/orders", heading: null },
    ];

    for (const t of targets) {
      const nav = screen.getByRole("navigation", { name: "Main" });
      const link = within(nav).getByRole("link", { name: new RegExp(`^${t.label}`) });
      fireEvent.click(link);
      await waitFor(
        () => {
          expect(router.state.location.pathname).toBe(t.path);
        },
        { timeout: 3000 },
      );
      if (t.heading) {
        await waitFor(() => {
          expect(screen.getByRole("heading", { name: t.heading })).toBeInTheDocument();
        });
      }
    }
  });
});
