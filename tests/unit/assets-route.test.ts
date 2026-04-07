import { afterEach, describe, expect, it, vi } from "vitest";

const originalEnv = { ...process.env };

const { createAsset, getRequiredUser } = vi.hoisted(() => {
  const hoistedCreateAsset = vi.fn();
  const hoistedGetRequiredUser = vi.fn();

  return {
    createAsset: hoistedCreateAsset,
    getRequiredUser: hoistedGetRequiredUser,
  };
});

vi.mock("@/lib/authz", () => ({
  getRequiredUser,
}));

vi.mock("@/lib/db/assets", () => ({
  createAsset,
  getAssets: vi.fn(),
  searchAssets: vi.fn(),
}));

afterEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env = { ...originalEnv };
});

function setNodeEnv(value: string) {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

describe("assets route", () => {
  it("disables asset creation in production by default", async () => {
    setNodeEnv("production");
    delete process.env.ENABLE_ASSET_WRITE_API;
    getRequiredUser.mockResolvedValue({ id: "user-1" });

    const { POST } = await import("@/app/api/assets/route");
    const response = await POST(
      new Request("http://localhost/api/assets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          symbol: "TEST",
          name: "Test Asset",
          exchange: "NASDAQ",
          currency: "USD",
          type: "STOCK",
        }),
      })
    );

    expect(response.status).toBe(403);
    expect(createAsset).not.toHaveBeenCalled();

    const payload = (await response.json()) as { ok: boolean; error: { code: string } };
    expect(payload.ok).toBe(false);
    expect(payload.error.code).toBe("asset_write_disabled");
  });

  it("allows asset creation in production when explicitly enabled", async () => {
    setNodeEnv("production");
    process.env.ENABLE_ASSET_WRITE_API = "true";
    getRequiredUser.mockResolvedValue({ id: "user-1" });
    createAsset.mockResolvedValue({
      id: "asset-1",
      symbol: "TEST",
    });

    const { POST } = await import("@/app/api/assets/route");
    const response = await POST(
      new Request("http://localhost/api/assets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          symbol: "TEST",
          name: "Test Asset",
          exchange: "NASDAQ",
          currency: "USD",
          type: "STOCK",
        }),
      })
    );

    expect(response.status).toBe(201);
    expect(createAsset).toHaveBeenCalledWith({
      symbol: "TEST",
      name: "Test Asset",
      exchange: "NASDAQ",
      currency: "USD",
      type: "STOCK",
    });
  });
});
