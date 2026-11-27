import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import BetPanel from "./BetPanel.vue";

describe("bet panel", () => {
  it("requires a new offer after changed odds and shows the rejection reason", async () => {
    const offer = {
      offerId: "old",
      matchId: "1",
      outcome: "HOME" as const,
      odds: "2.10",
      expiresAt: "2099-01-01T00:00:00Z",
    };
    const wrapper = mount(BetPanel, {
      props: {
        offer,
        expired: false,
        bet: {
          betId: "1",
          status: "rejected",
          reason: "odds_changed",
          odds: "2.10",
          amount: "3.00",
        },
        lastOfferId: "old",
        busy: false,
        blocked: false,
        error: null,
      },
    });
    expect(wrapper.text()).toContain("Коэффициент изменился");
    expect(
      wrapper.get('button[type="submit"]').attributes("disabled"),
    ).toBeDefined();
    await wrapper.get('button[type="button"]').trigger("click");
    expect(wrapper.emitted("refreshOffer")).toHaveLength(1);
    await wrapper.setProps({
      offer: { ...offer, offerId: "new", odds: "3.11" },
    });
    expect(
      wrapper.get('button[type="submit"]').attributes("disabled"),
    ).toBeUndefined();
    expect(wrapper.emitted("submit")).toBeUndefined();
  });
});
