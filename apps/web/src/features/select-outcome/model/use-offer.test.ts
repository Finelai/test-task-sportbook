import { mount, flushPromises } from "@vue/test-utils";
import { defineComponent } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useOffer } from "./use-offer";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/shared/api/http", () => ({ api: { POST: post } }));
const offer = {
  offerId: "offer-1",
  matchId: "match-1",
  outcome: "HOME",
  odds: "2.10",
  expiresAt: "2030-01-01T00:00:10Z",
};

function setup() {
  let state!: ReturnType<typeof useOffer>;
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useOffer();

        return () => null;
      },
    }),
  );

  return { state, wrapper };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
  post.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});
describe("offer", () => {
  it("requests the chosen match and outcome and retains the offered price", async () => {
    post.mockResolvedValue({
      data: offer,
      response: new Response(null, { status: 200 }),
    });
    const { state, wrapper } = setup();
    await state.select("match-1", "HOME");
    expect(post).toHaveBeenCalledWith("/api/v1/line/offers", {
      body: { matchId: "match-1", outcome: "HOME" },
    });
    expect(state.offer.value?.odds).toBe("2.10");
    expect(state.offer.value?.expiresAt).toBe(offer.expiresAt);
    expect(state.expired.value).toBe(false);
    wrapper.unmount();
  });
  it("ignores a previous response arriving after a new selection", async () => {
    let resolveFirst!: (value: unknown) => void;
    post
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({
        data: { ...offer, offerId: "new", outcome: "AWAY" },
        response: new Response(null, { status: 200 }),
      });
    const { state, wrapper } = setup();
    const first = state.select("match-1", "HOME");
    await state.select("match-1", "AWAY");
    resolveFirst({
      data: offer,
      response: new Response(null, { status: 200 }),
    });
    await first;
    expect(state.offer.value?.offerId).toBe("new");
    wrapper.unmount();
  });
  it.each([
    [409, "Рынок закрыт"],
    [503, "Линия временно недоступна"],
  ])("shows error %i", async (status, message) => {
    post.mockResolvedValue({
      error: { code: "error", message: "error" },
      response: new Response(null, { status }),
    });
    const { state, wrapper } = setup();
    await state.select("match-1", "HOME");
    expect(state.error.value).toBe(message);
    wrapper.unmount();
  });
  it("expires the offer and refreshes it without placing a bet", async () => {
    post
      .mockResolvedValueOnce({
        data: offer,
        response: new Response(null, { status: 200 }),
      })
      .mockResolvedValueOnce({
        data: {
          ...offer,
          offerId: "offer-2",
          odds: "3.11",
          expiresAt: "2030-01-01T00:00:30Z",
        },
        response: new Response(null, { status: 200 }),
      });
    const { state, wrapper } = setup();
    await state.select("match-1", "HOME");
    expect(state.remainingSeconds.value).toBe(10);
    vi.advanceTimersByTime(3000);
    expect(state.remainingSeconds.value).toBe(7);
    vi.advanceTimersByTime(7000);
    expect(state.remainingSeconds.value).toBe(0);
    expect(state.expired.value).toBe(true);
    await state.refresh();
    await flushPromises();
    expect(state.expired.value).toBe(false);
    expect(state.offer.value?.odds).toBe("3.11");
    expect(post).toHaveBeenCalledTimes(2);
    wrapper.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
