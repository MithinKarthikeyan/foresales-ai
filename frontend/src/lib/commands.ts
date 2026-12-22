/** Pages the command palette (Ctrl/Cmd+K) can jump to. */
export type PageCommand = { to: string; label: string; keywords: string };

export const PAGE_COMMANDS: PageCommand[] = [
  { to: "/", label: "Upload your data", keywords: "home landing csv excel upload" },
  { to: "/demo", label: "Demo: Amazon sales", keywords: "demo amazon overview kpi" },
  { to: "/orders", label: "Orders", keywords: "order shipped delivered returned status table" },
  { to: "/products", label: "Products", keywords: "catalog style sku size quiet" },
  { to: "/regions", label: "Regions", keywords: "states cities customers ship-to map" },
  { to: "/analytics", label: "Sales Analytics", keywords: "trend weekday moving average" },
  { to: "/forecast", label: "Sales Forecasting", keywords: "predict future horizon" },
  { to: "/assistant", label: "AI Assistant", keywords: "chat ask question gemini" },
  { to: "/categories", label: "Product Categories", keywords: "revenue ranking orbit" },
  { to: "/explorer", label: "Data Explorer", keywords: "table rows search" },
  { to: "/model", label: "Model Performance", keywords: "accuracy leaderboard mae mape" },
  { to: "/reports", label: "Demo sales report", keywords: "reports export csv print download amazon" },
  { to: "/settings", label: "Settings", keywords: "backend url 3d theme" },
  { to: "/admin", label: "Admin (users)", keywords: "approve suspend delete password users" },
  { to: "/upload", label: "Upload & datasets", keywords: "csv excel your data" },
  { to: "/dashboard", label: "Dashboard (your data)", keywords: "workspace" },
  { to: "/insights", label: "AI insights", keywords: "gemini summary" },
  { to: "/analyst", label: "AI analyst", keywords: "ask your data" },
  { to: "/predict", label: "Forecast & ML (your data)", keywords: "anomaly segments" },
  { to: "/report", label: "Dataset report (your data)", keywords: "reports pdf excel download" },
];

/** Case-insensitive match on label or keywords; every typed word must appear. */
export function matchPages(query: string): PageCommand[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return PAGE_COMMANDS;
  return PAGE_COMMANDS.filter((c) => {
    const hay = `${c.label} ${c.keywords}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
