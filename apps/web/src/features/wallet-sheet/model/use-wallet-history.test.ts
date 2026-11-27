import { mount, flushPromises } from "@vue/test-utils";
import { defineComponent } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWalletHistory } from "./use-wallet-history";
const get = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>());
vi.mock("@/shared/api/http", () => ({ api: { GET: get } }));

function setup() {
  let state!: ReturnType<typeof useWalletHistory>;
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useWalletHistory();

        return () => null;
      },
    }),
  );

  return { state, wrapper };
}

beforeEach(() => get.mockReset());
describe("wallet history", () => {
  it("loads pages without duplicate operations", async () => {
    get
      .mockResolvedValueOnce({
        data: {
          items: [
            {
              id: "2",
              type: "credit",
              amount: "10.00",
              createdAt: "2026-01-01T00:00:00Z",
            },
          ],
          nextCursor: "2",
        },
      })
      .mockResolvedValueOnce({
        data: {
          items: [
            {
              id: "2",
              type: "credit",
              amount: "10.00",
              createdAt: "2026-01-01T00:00:00Z",
            },
            {
              id: "1",
              type: "debit",
              amount: "3.00",
              createdAt: "2026-01-01T00:00:00Z",
            },
          ],
          nextCursor: null,
        },
      });
    const { state, wrapper } = setup();
    await state.refresh();
    await state.more();
    expect(state.items.value).toHaveLength(2);
    expect(get).toHaveBeenLastCalledWith("/api/v1/wallet/operations", {
      params: { query: { cursor: "2" } },
    });
    wrapper.unmount();
  });
  it("retains the list when pagination fails and retries", async () => {
    get
      .mockResolvedValueOnce({
        data: {
          items: [
            {
              id: "2",
              type: "credit",
              amount: "10.00",
              createdAt: "2026-01-01T00:00:00Z",
            },
          ],
          nextCursor: "2",
        },
      })
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ data: { items: [], nextCursor: null } });
    const { state, wrapper } = setup();
    await state.refresh();
    await state.more();
    expect(state.error.value).toBeTruthy();
    expect(state.items.value).toHaveLength(1);
    await state.retry();
    expect(state.error.value).toBeNull();
    wrapper.unmount();
  });
  it("ignores stale page results after refreshing", async () => {
    let resolve!: (value: unknown) => void;
    get
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      )
      .mockResolvedValueOnce({ data: { items: [], nextCursor: null } });
    const { state, wrapper } = setup();
    const first = state.refresh();
    await state.refresh();
    resolve({
      data: {
        items: [
          {
            id: "1",
            type: "credit",
            amount: "1.00",
            createdAt: "2026-01-01T00:00:00Z",
          },
        ],
        nextCursor: null,
      },
    });
    await first;
    await flushPromises();
    expect(state.items.value).toHaveLength(0);
    wrapper.unmount();
  });
});
