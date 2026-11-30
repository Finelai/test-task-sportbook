import { flushPromises, mount } from "@vue/test-utils";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyBetsPage from "./MyBetsPage.vue";
const get = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>());
const line = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
vi.mock("@/shared/api/http", () => ({
  api: {
    GET: (path: string, ...args: unknown[]) =>
      path === "/api/v1/line" ? line() : get(path, ...args),
  },
}));
const pending = {
  createdAt: "2026-01-01T00:00:00Z",
  betId: "one",
  status: "pending",
  amount: "3.00",
  odds: "2.10",
  matchId: null,
  outcome: null,
};
const accepted = {
  createdAt: "2026-01-01T00:00:00Z",
  betId: "two",
  status: "accepted",
  amount: "4.00",
  odds: "3.00",
  matchId: "match-2",
  outcome: "HOME",
};
const rejected = {
  createdAt: "2026-01-01T00:00:00Z",
  betId: "three",
  status: "rejected",
  amount: "5.00",
  odds: "1.99",
  matchId: null,
  outcome: null,
  reason: "insufficient_funds",
};
beforeEach(() => {
  get.mockReset();
  line.mockReset();
  line.mockResolvedValue({ data: { version: 1, matches: [] } });
});
describe("my bets", () => {
  it("shows loading and an empty state", async () => {
    let resolve!: (value: unknown) => void;
    get.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const wrapper = mount(MyBetsPage);
    await wrapper.vm.$nextTick();
    expect(wrapper.text()).toContain("Загрузка ставок");
    resolve({
      data: { items: [], nextCursor: null },
      response: new Response(null, { status: 200 }),
    });
    await flushPromises();
    expect(wrapper.text()).toContain("У вас пока нет ставок");
    wrapper.unmount();
  });
  it("renders states and pages without duplicate bets", async () => {
    get
      .mockResolvedValueOnce({
        data: { items: [pending, accepted], nextCursor: "cursor-1" },
      })
      .mockResolvedValueOnce({
        data: { items: [accepted, rejected], nextCursor: null },
      });
    const wrapper = mount(MyBetsPage);
    await flushPromises();
    expect(wrapper.text()).toContain("Обрабатывается");
    expect(wrapper.text()).toContain("Принята");
    expect(wrapper.text()).toContain("Матч и исход уточняются");
    expect(wrapper.text()).toContain("match-2");
    expect(wrapper.text()).toContain("Победа первой команды");
    await wrapper.get("button").trigger("click");
    await flushPromises();
    expect(get).toHaveBeenLastCalledWith("/api/v1/bets", {
      params: { query: { cursor: "cursor-1" } },
    });
    expect(wrapper.findAll("li")).toHaveLength(3);
    expect(wrapper.text()).toContain("Отклонена");
    expect(wrapper.text()).toContain("Недостаточно средств");
    expect(wrapper.text()).not.toContain("Показать ещё");
    wrapper.unmount();
  });
  it("shows an error and retries the failed page", async () => {
    get
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ data: { items: [pending], nextCursor: null } });
    const wrapper = mount(MyBetsPage);
    await flushPromises();
    expect(wrapper.text()).toContain("Не удалось загрузить ставки");
    await wrapper.get("button").trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Обрабатывается");
    wrapper.unmount();
  });
  it("retains loaded bets and retries the same cursor after a page error", async () => {
    get
      .mockResolvedValueOnce({ data: { items: [pending], nextCursor: "next" } })
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ data: { items: [accepted], nextCursor: null } });
    const wrapper = mount(MyBetsPage);
    await flushPromises();
    await wrapper.get("button").trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Обрабатывается");
    expect(wrapper.text()).toContain("Не удалось загрузить ставки");
    await wrapper.get("button").trigger("click");
    await flushPromises();
    expect(get).toHaveBeenLastCalledWith("/api/v1/bets", {
      params: { query: { cursor: "next" } },
    });
    expect(wrapper.findAll("li")).toHaveLength(2);
    wrapper.unmount();
  });
  it("shows known match data even if the outcome is not available", async () => {
    get.mockResolvedValueOnce({
      data: { items: [{ ...pending, matchId: "match-1" }], nextCursor: null },
    });
    const wrapper = mount(MyBetsPage);
    await flushPromises();
    expect(wrapper.text()).toContain("match-1");
    expect(wrapper.text()).toContain("Матч и исход уточняются");
    wrapper.unmount();
  });
  it("uses team names for match and outcome when the line is available", async () => {
    line.mockResolvedValueOnce({
      data: {
        version: 1,
        matches: [
          {
            matchId: "match-2",
            homeTeam: "Bayern",
            awayTeam: "Dortmund",
            open: true,
            quotes: [],
          },
        ],
      },
    });
    get.mockResolvedValueOnce({
      data: { items: [accepted], nextCursor: null },
    });
    const wrapper = mount(MyBetsPage);
    await flushPromises();
    expect(wrapper.text()).toContain("Матч: Bayern — Dortmund");
    expect(wrapper.text()).toContain("Исход: Победа Bayern");
    wrapper.unmount();
  });
  it("keeps history visible with a clear outcome when the line is unavailable", async () => {
    line.mockRejectedValueOnce(new TypeError("offline"));
    get.mockResolvedValueOnce({
      data: { items: [accepted], nextCursor: null },
    });
    const wrapper = mount(MyBetsPage);
    await flushPromises();
    expect(wrapper.text()).toContain("Матч: match-2");
    expect(wrapper.text()).toContain("Победа первой команды");
    wrapper.unmount();
  });
  it("shows the local creation time in the card", async () => {
    const createdAt = new Date(2026, 6, 14, 19, 1).toISOString();
    get.mockResolvedValueOnce({
      data: {
        items: [{ ...accepted, createdAt }],
        nextCursor: null,
      },
    });
    const wrapper = mount(MyBetsPage);
    await flushPromises();
    expect(wrapper.text()).toContain("2026.14.07 в 19:01");
    expect(wrapper.get("time").attributes("datetime")).toBe(createdAt);
    wrapper.unmount();
  });
});
