import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createPerfServer } from "./server.mjs";

test("serves the supplied build and deterministic API with an SSE snapshot", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sportbook-perf-server-"));
  await writeFile(join(dir, "index.html"), "<main>build fixture</main>");
  const server = createPerfServer(dir);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.match(await (await fetch(url + "/")).text(), /build fixture/);
    assert.equal((await fetch(url + "/readyz")).status, 200);
    assert.deepEqual(await (await fetch(url + "/api/v1/wallet")).json(), {
      available: "100.00",
      reserved: "0.00",
    });
    assert.deepEqual(await (await fetch(url + "/api/v1/bets")).json(), {
      items: [],
      nextCursor: null,
    });
    const betResponse = await fetch(url + "/api/v1/bets", { method: "POST" });
    assert.equal(betResponse.status, 202);
    assert.equal((await betResponse.json()).betId, "perf-bet");
    assert.equal(
      (await (await fetch(url + "/api/v1/wallet")).json()).available,
      "100.00",
    );
    const controller = new AbortController();
    const response = await fetch(url + "/api/v1/line/events", {
      signal: controller.signal,
    });
    assert.match(
      new TextDecoder().decode((await response.body.getReader().read()).value),
      /^event: snapshot\n/,
    );
    controller.abort();
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  }
});
