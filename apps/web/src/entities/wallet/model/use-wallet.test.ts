import { mount, flushPromises } from "@vue/test-utils";
import { defineComponent } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWallet } from "./use-wallet";
const get = vi.hoisted(() => vi.fn());
vi.mock("@/shared/api/http", () => ({ api: { GET: get } }));
beforeEach(() => {
  get.mockReset();
});

function setup() {
  let state!: ReturnType<typeof useWallet>;
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useWallet();

        return () => null;
      },
    }),
  );

  return { state, wrapper };
}

describe("wallet", () => {
  it("loads the balance and retains it when refresh fails", async () => {
    get
      .mockResolvedValueOnce({ data: { available: "10.00", reserved: "1.00" } })
      .mockResolvedValueOnce({ response: new Response(null, { status: 503 }) });
    const { state, wrapper } = setup();
    await flushPromises();
    expect(state.balance.value?.available).toBe("10.00");
    await state.refresh();
    expect(state.balance.value?.available).toBe("10.00");
    expect(state.error.value).toContain("Не удалось");
    wrapper.unmount();
  });
  it("reads the balance again when refresh is requested during an earlier read", async () => {
    let resolve!: (value: unknown) => void;
    get
      .mockImplementationOnce(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      )
      .mockResolvedValueOnce({
        data: { available: "10.00", reserved: "0.00" },
      });
    const { state, wrapper } = setup();
    await Promise.resolve();
    const second = state.refresh();
    resolve({ data: { available: "0.00", reserved: "0.00" } });
    await second;
    expect(get).toHaveBeenCalledTimes(2);
    expect(state.balance.value?.available).toBe("10.00");
    wrapper.unmount();
  });
});
