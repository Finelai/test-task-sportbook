import { onUnmounted, ref } from "vue";
import type { LineSnapshot, Match, MatchUpdated } from "@/shared/api/types";

type Connection = "loading" | "connected" | "reconnecting";

function isMatch(value: unknown): value is Match {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const match = value as Record<string, unknown>;

  return (
    typeof match.matchId === "string" &&
    typeof match.homeTeam === "string" &&
    typeof match.awayTeam === "string" &&
    typeof match.open === "boolean" &&
    Array.isArray(match.quotes) &&
    match.quotes.every((quote: unknown) => {
      if (typeof quote !== "object" || quote === null) {
        return false;
      }

      const item = quote as Record<string, unknown>;

      return (
        (item.outcome === "HOME" ||
          item.outcome === "DRAW" ||
          item.outcome === "AWAY") &&
        typeof item.odds === "string"
      );
    })
  );
}

function parse(data: string): unknown {
  try {
    return JSON.parse(data) as unknown;
  } catch {
    return null;
  }
}

function isSnapshot(value: unknown): value is LineSnapshot {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const snapshot = value as Record<string, unknown>;

  return (
    Number.isSafeInteger(snapshot.version) &&
    Array.isArray(snapshot.matches) &&
    snapshot.matches.every(isMatch)
  );
}

function isUpdate(value: unknown): value is MatchUpdated {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const update = value as Record<string, unknown>;

  return Number.isSafeInteger(update.version) && isMatch(update.match);
}

export function useLine() {
  const snapshot = ref<LineSnapshot | null>(null);
  const connection = ref<Connection>("loading");
  const error = ref<string | null>(null);
  const updates = ref(0);
  let currentSnapshot = false;
  const source = new EventSource("/api/v1/line/events");

  source.addEventListener("snapshot", (event: MessageEvent<string>) => {
    const value = parse(event.data);

    if (!isSnapshot(value)) {
      error.value = "Не удалось прочитать обновление линии";

      return;
    }

    snapshot.value = value;
    updates.value++;
    currentSnapshot = true;
    connection.value = "connected";
    error.value = null;
  });

  source.addEventListener("match_updated", (event: MessageEvent<string>) => {
    const value = parse(event.data);

    if (!isUpdate(value)) {
      error.value = "Не удалось прочитать обновление линии";

      return;
    }

    if (
      !currentSnapshot ||
      !snapshot.value ||
      value.version <= snapshot.value.version
    ) {
      return;
    }

    const matches = snapshot.value.matches.map((match) =>
      match.matchId === value.match.matchId ? value.match : match,
    );
    snapshot.value = { version: value.version, matches };
    updates.value++;
    error.value = null;
  });

  source.onerror = () => {
    currentSnapshot = false;
    connection.value = "reconnecting";
  };

  onUnmounted(() => source.close());

  return { snapshot, connection, error, updates };
}
