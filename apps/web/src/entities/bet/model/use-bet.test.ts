import { mount, flushPromises } from "@vue/test-utils";
import { defineComponent } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useBet } from "./use-bet";
const { post, get } = vi.hoisted(() => ({
  post: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
  get: vi.fn<(...args: unknown[]) => Promise<unknown>>(),
}));
vi.mock("@/shared/api/http", () => ({ api: { POST: post, GET: get } }));
const offer = {
  offerId: "offer",
  matchId: "1",
  outcome: "HOME" as const,
  odds: "2.10",
  expiresAt: "2099-01-01T00:00:00Z",
};

function setup() {
  const refresh = vi.fn().mockResolvedValue(undefined);
  let state!: ReturnType<typeof useBet>;
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useBet(refresh);

        return () => null;
      },
    }),
  );

  return { state, wrapper, refresh };
}

beforeEach(() => {
  sessionStorage.clear();
  post.mockReset();
  get.mockReset();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});
describe("bet lifecycle", () => {
  it("sends offered odds, polls pending and refreshes balance on acceptance", async () => {
    post.mockResolvedValue({
      data: { betId: "bet-1", status: "pending", amount: "3.00", odds: "2.10" },
      response: new Response(null, { status: 202 }),
    });
    get.mockResolvedValue({
      data: {
        betId: "bet-1",
        status: "accepted",
        amount: "3.00",
        odds: "2.10",
      },
      response: new Response(null, { status: 200 }),
    });
    const { state, wrapper, refresh } = setup();
    await state.submit(offer, "3");
    expect((post.mock.calls[0]?.[1] as { body: unknown }).body).toEqual({
      offerId: "offer",
      odds: "2.10",
      amount: "3.00",
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(get).toHaveBeenCalledWith("/api/v1/bets/{betId}", {
      params: { path: { betId: "bet-1" } },
    });
    expect(state.bet.value?.status).toBe("accepted");
    expect(refresh).toHaveBeenCalledOnce();
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(3000);
    expect(get).toHaveBeenCalledTimes(1);
  });
  it("keeps uncertain operation unchanged across reload", async () => {
    post.mockRejectedValueOnce(new TypeError("offline"));
    const first = setup();
    await first.state.submit(offer, "3");
    const original = post.mock.calls[0]?.[1];
    first.wrapper.unmount();
    const second = setup();
    post.mockResolvedValueOnce({
      response: new Response(null, { status: 503 }),
      error: { code: "unavailable", message: "unavailable" },
    });
    await second.state.retry();
    await flushPromises();
    expect(post.mock.calls[1]?.[1]).toEqual(original);
    expect(second.state.blocked.value).toBe(true);
    second.wrapper.unmount();
  });
  it("requires a new offer after rejection for changed odds", async () => {
    post.mockResolvedValue({
      data: {
        betId: "1",
        status: "rejected",
        reason: "odds_changed",
        amount: "3.00",
        odds: "2.10",
      },
      response: new Response(null, { status: 202 }),
    });
    const { state, wrapper } = setup();
    await state.submit(offer, "3");
    await state.submit(offer, "3");
    expect(post).toHaveBeenCalledTimes(1);
    await state.submit({ ...offer, offerId: "new" }, "3");
    expect(post).toHaveBeenCalledTimes(2);
    wrapper.unmount();
  });

  it("does not overlap status requests and resumes polling after reload", async () => {
    post.mockResolvedValue({
      data: { betId: "bet-1", status: "pending", amount: "3.00", odds: "2.10" },
      response: new Response(null, { status: 202 }),
    });
    let resolve!: (value: unknown) => void;
    get.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const first = setup();
    await first.state.submit(offer, "3");
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(5000);
    expect(get).toHaveBeenCalledTimes(1);
    first.wrapper.unmount();
    resolve({
      data: { betId: "bet-1", status: "pending", amount: "3.00", odds: "2.10" },
      response: new Response(null, { status: 200 }),
    });
    get.mockResolvedValueOnce({
      response: new Response(null, { status: 503 }),
      error: {},
    });
    const second = setup();
    expect(second.state.blocked.value).toBe(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(second.state.error.value).toContain("недоступен");
    expect(second.state.blocked.value).toBe(true);
    second.wrapper.unmount();
  });
});
