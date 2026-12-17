import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { call, ws } from "@/services/workspace";
import { getToken, setToken, takeSignOutReason } from "@/services/session";
import { api } from "@/services/api";

type Call = [string, RequestInit];
const fetchMock = vi.fn();
const headersOf = (i = 0) => ((fetchMock.mock.calls[i] as Call)[1].headers ?? {}) as Record<string, string>;
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe("workspace call() authentication", () => {
  it("sends the Bearer token and keeps X-Session-Id when signed in", async () => {
    setToken("tok-123");
    fetchMock.mockResolvedValueOnce(ok([]));
    await call("/datasets");
    const h = headersOf();
    expect(h["Authorization"]).toBe("Bearer tok-123");
    expect(h["X-Session-Id"]).toBeTruthy();
  });

  it("sends no Authorization header when signed out", async () => {
    fetchMock.mockResolvedValueOnce(ok([]));
    await call("/datasets");
    expect(headersOf()["Authorization"]).toBeUndefined();
  });

  it("does not set Content-Type for FormData uploads, but still sends the token", async () => {
    setToken("tok-up");
    fetchMock.mockResolvedValueOnce(ok({ id: "x" }));
    await ws.upload(new File(["a,b\n1,2"], "s.csv", { type: "text/csv" }));
    const [, init] = fetchMock.mock.calls[0] as Call;
    expect(init.body).toBeInstanceOf(FormData);
    expect(headersOf()["Content-Type"]).toBeUndefined();
    expect(headersOf()["Authorization"]).toBe("Bearer tok-up");
  });

  it("sets Content-Type for JSON bodies", async () => {
    setToken("tok-json");
    fetchMock.mockResolvedValueOnce(ok({ answer: "x" }));
    await ws.ask("d1", "hi");
    expect(headersOf()["Content-Type"]).toBe("application/json");
    expect(headersOf()["Authorization"]).toBe("Bearer tok-json");
  });

  it("report downloads send the token (a plain link could not)", async () => {
    setToken("tok-pdf");
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    fetchMock.mockResolvedValueOnce(new Response(new Blob(["%PDF"]), { status: 200, headers: { "Content-Disposition": 'attachment; filename="r.pdf"' } }));
    await ws.downloadReport("d1", "pdf", false);
    expect(String((fetchMock.mock.calls[0] as Call)[0])).toContain("/datasets/d1/report.pdf");
    expect(headersOf()["Authorization"]).toBe("Bearer tok-pdf");
  });

  it("a 401 signs the user out and keeps the backend message for the login screen", async () => {
    setToken("expired");
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Your session has ended. Please sign in again." }), { status: 401 }));
    await expect(call("/datasets")).rejects.toThrow();
    expect(getToken()).toBeNull();
    expect(takeSignOutReason()).toBe("Your session has ended. Please sign in again.");
    expect(takeSignOutReason()).toBeNull();                      // shown once
  });

  it("the main API client sends the same token", async () => {
    setToken("tok-api");
    fetchMock.mockResolvedValueOnce(ok({ total_sales: 1 }));
    await api.summary();
    expect(headersOf()["Authorization"]).toBe("Bearer tok-api");
  });
});
