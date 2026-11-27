import { mount } from "@vue/test-utils";
import { defineComponent, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLine } from "./use-line";

class FakeEventSource {
  static current: FakeEventSource;
  listeners = new Map<string, (event: MessageEvent) => void>();
  onerror: (() => void) | null = null;
  close = vi.fn();
  constructor(public url: string) {
    FakeEventSource.current = this;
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
const match = {
  matchId: "1",
  homeTeam: "A",
  awayTeam: "B",
  open: true,
  quotes: [{ outcome: "HOME", odds: "2.00" }],
};

function setup() {
  let state!: ReturnType<typeof useLine>;
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useLine();

        return () => null;
      },
    }),
  );

  return { state, wrapper, source: FakeEventSource.current };
}

vi.stubGlobal("EventSource", FakeEventSource);
afterEach(() => {
  vi.clearAllMocks();
});
describe("live line", () => {
  it("loads snapshot and applies only newer updates", async () => {
    const { state, wrapper, source } = setup();
    expect(source.url).toBe("/api/v1/line/events");
    expect(state.connection.value).toBe("loading");
    source.emit("match_updated", { version: 2, match });
    expect(state.snapshot.value).toBeNull();
    source.emit("snapshot", { version: 3, matches: [match] });
    source.emit("match_updated", {
      version: 3,
      match: { ...match, homeTeam: "old" },
    });
    source.emit("match_updated", {
      version: 4,
      match: { ...match, homeTeam: "new" },
    });
    await nextTick();
    expect(state.connection.value).toBe("connected");
    expect(state.updates.value).toBe(2);
    expect(state.snapshot.value?.matches[0]?.homeTeam).toBe("new");
    source.emit("match_updated", { version: 3, match });
    expect(state.snapshot.value?.version).toBe(4);
    wrapper.unmount();
    expect(source.close).toHaveBeenCalledOnce();
  });
  it("keeps the snapshot while reconnecting and accepts a lower version on a new snapshot", () => {
    const { state, wrapper, source } = setup();
    source.emit("snapshot", { version: 10, matches: [match] });
    source.onerror?.();
    expect(state.connection.value).toBe("reconnecting");
    source.emit("match_updated", {
      version: 11,
      match: { ...match, homeTeam: "stale" },
    });
    expect(state.snapshot.value?.matches[0]?.homeTeam).toBe("A");
    source.emit("snapshot", {
      version: 1,
      matches: [{ ...match, homeTeam: "restart" }],
    });
    expect(state.snapshot.value?.version).toBe(1);
    expect(state.snapshot.value?.matches[0]?.homeTeam).toBe("restart");
    wrapper.unmount();
  });
  it("ignores invalid events without losing the snapshot", () => {
    const { state, wrapper, source } = setup();
    source.emit("snapshot", { version: 1, matches: [match] });
    source.listeners.get("snapshot")?.(
      new MessageEvent("snapshot", { data: "bad" }),
    );
    source.emit("match_updated", { version: "bad", match: null });
    expect(state.snapshot.value?.version).toBe(1);
    wrapper.unmount();
  });
});
