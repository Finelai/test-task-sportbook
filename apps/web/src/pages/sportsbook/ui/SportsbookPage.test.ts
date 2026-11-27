import { mount } from "@vue/test-utils";
import { describe, expect, it, vi } from "vitest";
import SportsbookPage from "./SportsbookPage.vue";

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
    const wrapper = mount(SportsbookPage);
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
    Source.instance.onerror?.();
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("Переподключение");
    expect(wrapper.text()).toContain("A");
    wrapper.unmount();
  });
});
