import { flushPromises, mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App.vue";
const get = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>());
vi.mock("@/shared/api/http", () => ({
  api: {
    GET: (path: string) =>
      path === "/api/v1/line"
        ? Promise.resolve({ data: { version: 1, matches: [] } })
        : path === "/api/v1/wallet"
          ? Promise.resolve({ data: { available: "10.00", reserved: "0.00" } })
          : get(path),
  },
}));
vi.mock("@/pages/sportsbook", () => ({
  SportsbookPage: { template: "<div>Тестовая линия</div>" },
}));
afterEach(() => {
  window.location.hash = "";
  get.mockReset();
});
describe("navigation", () => {
  it("opens direct link and reloads bets on each return", async () => {
    get.mockResolvedValue({ data: { items: [], nextCursor: null } });
    window.location.hash = "#/my-bets";
    const wrapper = mount(App);
    await flushPromises();
    expect(wrapper.text()).toContain("У вас пока нет ставок");
    expect(wrapper.get('button[aria-haspopup="dialog"]').text()).toContain(
      "10.00",
    );
    expect(get).toHaveBeenCalledTimes(1);
    window.location.hash = "#/";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("Тестовая линия");
    expect(wrapper.get('button[aria-haspopup="dialog"]').text()).toContain(
      "10.00",
    );
    window.location.hash = "#/my-bets";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await flushPromises();
    expect(get).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });
});
