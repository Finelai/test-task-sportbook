import { mount, flushPromises } from "@vue/test-utils";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WalletSheet from "./WalletSheet.vue";
const get = vi.hoisted(() => vi.fn<(...args: unknown[]) => Promise<unknown>>());
vi.mock("@/shared/api/http", () => ({ api: { GET: get } }));
const props = {
  balance: { available: "10.00", reserved: "2.00" },
  loading: false,
  error: null,
  creditError: null,
  pending: false,
  busy: false,
  success: false,
  revision: 0,
};
let show: ReturnType<typeof vi.fn>;
let close: ReturnType<typeof vi.fn>;
beforeEach(() => {
  get.mockReset();
  get.mockResolvedValue({
    data: {
      items: [
        {
          id: "1",
          type: "credit",
          amount: "10.00",
          createdAt: "2026-01-01T00:00:00Z",
        },
      ],
      nextCursor: null,
    },
  });
  show = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  });
  close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  });
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value: show,
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value: close,
  });
});
afterEach(() => {
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
  delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
});
describe("wallet sheet", () => {
  it("opens balance and history and returns focus after closing", async () => {
    const wrapper = mount(WalletSheet, { attachTo: document.body, props });
    const button = wrapper.get('button[aria-haspopup="dialog"]');
    (button.element as HTMLButtonElement).focus();
    await button.trigger("click");
    await flushPromises();
    expect(show).toHaveBeenCalledOnce();
    expect(wrapper.text()).toContain("10.00");
    expect(wrapper.text()).toContain("2.00");
    expect(wrapper.text()).toContain("+10.00");
    expect(wrapper.emitted("refresh")).toHaveLength(1);
    await wrapper.get('button[aria-label="Закрыть кошелёк"]').trigger("click");
    await wrapper.vm.$nextTick();
    expect(close).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(button.element);
    wrapper.unmount();
  });
  it("refreshes history when money changes and closes on backdrop", async () => {
    const wrapper = mount(WalletSheet, { props });
    await wrapper.get('button[aria-haspopup="dialog"]').trigger("click");
    await flushPromises();
    await wrapper.setProps({ revision: 1 });
    await flushPromises();
    expect(get).toHaveBeenCalledTimes(2);
    await wrapper.get("dialog").trigger("click");
    expect(close).toHaveBeenCalledOnce();
    wrapper.unmount();
  });
  it("keeps a pending credit visible after close and reopen", async () => {
    const wrapper = mount(WalletSheet, { props: { ...props, pending: true } });
    await wrapper.get('button[aria-haspopup="dialog"]').trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Повторить пополнение");
    await wrapper.get('button[aria-label="Закрыть кошелёк"]').trigger("click");
    await wrapper.get('button[aria-haspopup="dialog"]').trigger("click");
    expect(wrapper.text()).toContain("Повторить пополнение");
    wrapper.unmount();
  });
  it("submits a credit and shows debits on a refreshed history", async () => {
    const wrapper = mount(WalletSheet, { props });
    await wrapper.get('button[aria-haspopup="dialog"]').trigger("click");
    await flushPromises();
    await wrapper.get("input").setValue("10");
    await wrapper.get("form").trigger("submit");
    expect(wrapper.emitted("submit")?.[0]).toEqual(["10"]);
    get.mockResolvedValueOnce({
      data: {
        items: [
          {
            id: "2",
            type: "debit",
            amount: "3.00",
            createdAt: "2026-01-01T00:00:00Z",
          },
        ],
        nextCursor: null,
      },
    });
    await wrapper.setProps({ revision: 1 });
    await flushPromises();
    expect(wrapper.text()).toContain("Списание");
    expect(wrapper.text()).toContain("−3.00");
    wrapper.unmount();
  });
  it("shows an empty history and permits retry after an error", async () => {
    get
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValueOnce({ data: { items: [], nextCursor: null } });
    const wrapper = mount(WalletSheet, { props });
    await wrapper.get('button[aria-haspopup="dialog"]').trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Не удалось загрузить историю операций");
    const retry = wrapper
      .findAll("button")
      .find((button) => button.text() === "Повторить");
    await retry!.trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Операций пока нет");
    wrapper.unmount();
  });
});
