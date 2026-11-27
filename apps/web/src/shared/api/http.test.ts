import { describe, expect, it, vi } from "vitest";
import { createApiClient, toApiError } from "./http";

describe("HTTP client", () => {
  it("returns a successful response", async () => {
    const client = createApiClient(
      vi
        .fn()
        .mockResolvedValue(
          new Response(
            JSON.stringify({ available: "10.00", reserved: "0.00" }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        ),
    );
    const result = await client.GET("/api/v1/wallet");
    expect(result.data?.available).toBe("10.00");
  });
  it.each([400, 409, 503])("exposes HTTP error %i", async (status) => {
    const client = createApiClient(
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ code: "failure", message: "failed" }), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    const result = await client.POST("/api/v1/bets", {
      params: { header: { "Idempotency-Key": "key" } },
      body: { offerId: "offer", odds: "2.00", amount: "1.00" },
    });
    expect(toApiError(result.response, result.error!)).toEqual({
      status,
      code: "failure",
      message: "failed",
    });
  });
  it("preserves network exceptions", async () => {
    const error = new TypeError("network unavailable");
    const client = createApiClient(vi.fn().mockRejectedValue(error));
    await expect(client.GET("/api/v1/wallet")).rejects.toBe(error);
  });
});
