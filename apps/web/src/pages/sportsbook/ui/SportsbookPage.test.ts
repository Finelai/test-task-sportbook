import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import SportsbookPage from "./SportsbookPage.vue";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/shared/api/http", () => ({
  api: {
    POST: post,
    GET: vi
      .fn()
      .mockResolvedValue({ data: { available: "0.00", reserved: "0.00" } }),
  },
}));

class Source {
  static instance: Source;
  listeners = new Map<string, (event: MessageEvent) => void>();
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor() {
    Source.instance = this;
  }
  addEventListener(name: string, listener: (event: MessageEvent) => void) {
    this.listeners.set(name, listener);
  }
  emit(name: string, data: unknown) {
    this.listeners.get(name)?.(
      new MessageEvent(name, { data: JSON.stringify(data) }),
    );
  }
}
vi.stubGlobal("EventSource", Source);
describe("sportsbook page", () => {
  it("shows loading, the snapshot and reconnecting while retaining matches", async () => {
    const wrapper = mount(SportsbookPage, {
      props: { refreshWallet: async () => {} },
    });
    expect(wrapper.text()).toContain("Загрузка линии");
    Source.instance.emit("snapshot", {
      version: 1,
      matches: [
        { matchId: "1", homeTeam: "A", awayTeam: "B", open: true, quotes: [] },
      ],
    });
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("A");
    expect(wrapper.text()).toContain("Линия обновляется");
    expect(wrapper.find(".bg-green-600").exists()).toBe(true);
    Source.instance.listeners.get("snapshot")?.(
      new MessageEvent("snapshot", { data: "bad" }),
    );
    await wrapper.vm.$nextTick();
    expect(wrapper.find(".bg-red-600").exists()).toBe(true);
    expect(wrapper.text()).toContain("Ошибка обновления линии");
    Source.instance.onerror?.();
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("Переподключение");
    expect(wrapper.find(".bg-red-600").exists()).toBe(true);
    expect(wrapper.text()).toContain("A");
    wrapper.unmount();
  });
  it("selects an outcome and keeps the offered price when the line changes", async () => {
    post.mockResolvedValue({
      data: {
        offerId: "offer",
        matchId: "1",
        outcome: "HOME",
        odds: "2.10",
        expiresAt: "2099-01-01T00:00:00Z",
      },
      response: new Response(null, { status: 200 }),
    });
    const wrapper = mount(SportsbookPage, {
      props: { refreshWallet: async () => {} },
    });
    const match = {
      matchId: "1",
      homeTeam: "A",
      awayTeam: "B",
      open: true,
      quotes: [{ outcome: "HOME", odds: "2.10" }],
    };
    Source.instance.emit("snapshot", { version: 1, matches: [match] });
    await wrapper.vm.$nextTick();
    await wrapper.get("button").trigger("click");
    await wrapper.vm.$nextTick();
    await wrapper.vm.$nextTick();
    expect(post).toHaveBeenCalledWith("/api/v1/line/offers", {
      body: { matchId: "1", outcome: "HOME" },
    });
    Source.instance.emit("match_updated", {
      version: 2,
      match: { ...match, quotes: [{ outcome: "HOME", odds: "3.11" }] },
    });
    await wrapper.vm.$nextTick();
    expect(wrapper.get("button").text()).toContain("3.11");
    expect(wrapper.get("aside").text()).toContain("2.10");
    expect(wrapper.get("aside").find("form").exists()).toBe(true);
    expect(wrapper.get("aside").text()).toContain("A — B");
    expect(wrapper.get("aside").text()).toContain("Победа A");
    wrapper.unmount();
  });
});
