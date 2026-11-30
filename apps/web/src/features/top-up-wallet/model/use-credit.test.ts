import { mount } from "@vue/test-utils";
import { defineComponent } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCredit } from "./use-credit";
const post = vi.hoisted(() =>
  vi.fn<(...args: unknown[]) => Promise<unknown>>(),
);
vi.mock("@/shared/api/http", () => ({ api: { POST: post } }));

function setup(refresh = vi.fn().mockResolvedValue(undefined)) {
  let state!: ReturnType<typeof useCredit>;
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useCredit(refresh);

        return () => null;
      },
    }),
  );

  return { state, wrapper, refresh };
}

beforeEach(() => {
  sessionStorage.clear();
  post.mockReset();
});
describe("credit", () => {
  it("validates and refreshes balance after successful credit", async () => {
    post.mockResolvedValue({
      data: { operationId: "1", available: "10.00", reserved: "0.00" },
      response: new Response(null, { status: 201 }),
    });
    const { state, refresh, wrapper } = setup();
    await state.submit("0");
    expect(post).not.toHaveBeenCalled();
    await state.submit("10");
    const args = post.mock.calls[0]?.[1] as {
      body: { amount: string };
      params: { header: { "Idempotency-Key": string } };
    };
    expect(args.body).toEqual({ amount: "10.00" });
    expect(args.params.header["Idempotency-Key"]).toBeTruthy();
    expect(refresh).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it("retains key and amount through network loss and reload", async () => {
    post.mockRejectedValueOnce(new TypeError("network"));
    const first = setup();
    await first.state.submit("10");
    const original = post.mock.calls[0]?.[1];
    first.wrapper.unmount();
    const second = setup();
    post.mockResolvedValueOnce({
      response: new Response(null, { status: 503 }),
      error: { code: "unavailable", message: "unavailable" },
    });
    await second.state.retry();
    expect(post.mock.calls[1]?.[1]).toEqual(original);
    expect(second.state.pending.value).toBe(true);
    second.wrapper.unmount();
  });
  it("prevents parallel submissions and retains the key after a conflict", async () => {
    let resolve!: (value: unknown) => void;
    post.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { state, wrapper } = setup();
    const first = state.submit("10");
    await state.submit("20");
    expect(post).toHaveBeenCalledTimes(1);
    resolve({
      response: new Response(null, { status: 409 }),
      error: { code: "conflict", message: "conflict" },
    });
    await first;
    expect(state.pending.value).toBe(true);
    expect(state.error.value).toContain("Конфликт");
    wrapper.unmount();
  });
});
