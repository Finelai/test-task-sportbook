import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import LineList from "./LineList.vue";
import type { Match } from "@/shared/api/types";

const matches: Match[] = Array.from({ length: 8 }, (_, i) => ({
  matchId: String(i),
  homeTeam: `Home ${i}`,
  awayTeam: `Away ${i}`,
  open: i !== 0,
  quotes: [
    { outcome: "HOME", odds: "2.10" },
    { outcome: "DRAW", odds: "3.20" },
    { outcome: "AWAY", odds: "4.30" },
  ],
}));
describe("line list", () => {
  it("shows eight matches and outcome prices and disables a closed market", () => {
    const wrapper = mount(LineList, { props: { matches } });
    expect(wrapper.findAll("li")).toHaveLength(8);
    expect(wrapper.text()).toContain("Home 0");
    expect(wrapper.text()).toContain("Away 7");
    expect(wrapper.text()).toContain("П1");
    expect(wrapper.text()).toContain("Х");
    expect(wrapper.text()).toContain("П2");
    expect(wrapper.text()).toContain("2.10");
    expect(wrapper.findAll("button")[3]?.text()).toBe("2.10");
    expect(
      wrapper.findAll("[data-outcome-heading]").map((item) => item.text()),
    ).toEqual(["П1", "Х", "П2"]);
    expect(wrapper.findAll("button")[3]?.attributes("aria-label")).toContain(
      "П1",
    );
    expect(
      wrapper
        .findAll("button")
        .slice(0, 3)
        .every((button) => button.attributes("disabled") !== undefined),
    ).toBe(true);
    expect(
      wrapper.findAll("button")[3]?.attributes("disabled"),
    ).toBeUndefined();
  });
});
