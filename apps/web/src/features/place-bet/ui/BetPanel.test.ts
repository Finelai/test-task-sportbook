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
        offerReady: true,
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
    expect(wrapper.find('button[type="submit"]').exists()).toBe(false);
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
  it("shows the form only for a usable offer and keeps retry available", async () => {
    const offer = {
      offerId: "1",
      matchId: "1",
      outcome: "HOME" as const,
      odds: "2.10",
      expiresAt: "2099-01-01T00:00:00Z",
    };
    const wrapper = mount(BetPanel, {
      props: {
        offer: null,
        expired: false,
        bet: null,
        lastOfferId: null,
        busy: false,
        blocked: false,
        error: null,
        offerReady: false,
      },
    });
    expect(wrapper.find("form").exists()).toBe(false);
    await wrapper.setProps({ offer, offerReady: true });
    expect(wrapper.find("form").exists()).toBe(true);
    await wrapper.setProps({ expired: true });
    expect(wrapper.find("form").exists()).toBe(false);
    await wrapper.setProps({
      expired: false,
      blocked: true,
      error: "Результат неизвестен",
    });
    expect(wrapper.find("form").exists()).toBe(false);
    expect(wrapper.text()).toContain("Повторить проверку");
  });

  it("does not offer a second bet on the same confirmed offer", () => {
    const offer = {
      offerId: "used",
      matchId: "1",
      outcome: "HOME" as const,
      odds: "2.10",
      expiresAt: "2099-01-01T00:00:00Z",
    };
    const wrapper = mount(BetPanel, {
      props: {
        offer,
        offerReady: true,
        expired: false,
        bet: { betId: "1", status: "accepted", amount: "1.00", odds: "2.10" },
        lastOfferId: "used",
        busy: false,
        blocked: false,
        error: null,
      },
    });
    expect(wrapper.find("form").exists()).toBe(false);
  });
});
