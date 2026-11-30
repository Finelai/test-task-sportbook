import { api } from "./http";
import type { Bet } from "./types";

async function checkTypes() {
  const result = await api.POST("/api/v1/bets", {
    params: { header: { "Idempotency-Key": "key" } },
    body: { offerId: "offer", odds: "2.00", amount: "1.00" },
  });
  const bet: Bet | undefined = result.data;
  void bet;
  // @ts-expect-error unknown path
  void api.POST("/api/v1/unknown", {});
  // @ts-expect-error unsupported method
  void api.DELETE("/api/v1/bets", {});
  // @ts-expect-error required idempotency header
  void api.POST("/api/v1/bets", {
    body: { offerId: "offer", odds: "2.00", amount: "1.00" },
  });
  void api.POST("/api/v1/bets", {
    params: { header: { "Idempotency-Key": "key" } },
    // @ts-expect-error incomplete request body
    body: { offerId: "offer" },
  });
}

void checkTypes;
