import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import OfferPanel from "./OfferPanel.vue";

describe("offer panel", () => {
  it("shows offered odds and expiration and offers refresh after expiry", async () => {
    const wrapper = mount(OfferPanel, {
      props: {
        offer: {
          offerId: "offer",
          matchId: "1",
          outcome: "HOME",
          odds: "2.10",
          expiresAt: "2030-01-01T00:00:10Z",
        },
        match: {
          matchId: "1",
          homeTeam: "Arsenal",
          awayTeam: "Chelsea",
          open: true,
          quotes: [],
        },
        remainingSeconds: 0,
        loading: false,
        expired: true,
        error: null,
      },
    });
    expect(wrapper.text()).toContain("2.10");
    expect(wrapper.text()).toContain("Arsenal — Chelsea");
    expect(wrapper.text()).toContain("Победа Arsenal");
    expect(wrapper.text()).not.toContain("2030-01-01");
    await wrapper.setProps({ remainingSeconds: 65 });
    expect(wrapper.text()).toContain("1:05");
    await wrapper.setProps({
      offer: { ...wrapper.props("offer")!, outcome: "AWAY" },
    });
    expect(wrapper.text()).toContain("Победа Chelsea");
    await wrapper.setProps({
      offer: { ...wrapper.props("offer")!, outcome: "DRAW" },
    });
    expect(wrapper.text()).toContain("Исход: Ничья");
    expect(wrapper.text()).toContain("истек");
    await wrapper.get("button").trigger("click");
    expect(wrapper.emitted("refresh")).toHaveLength(1);
  });
});
