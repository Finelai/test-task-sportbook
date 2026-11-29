import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const teams = [
  ["Arsenal", "Chelsea"],
  ["Liverpool", "Everton"],
  ["Barcelona", "Valencia"],
  ["Real Madrid", "Sevilla"],
  ["Bayern", "Dortmund"],
  ["Milan", "Inter"],
  ["Ajax", "PSV"],
  ["Porto", "Benfica"],
];
const snapshot = {
  version: 1,
  matches: teams.map(([homeTeam, awayTeam], i) => ({
    matchId: `match-${i + 1}`,
    homeTeam,
    awayTeam,
    open: true,
    quotes: [
      { outcome: "HOME", odds: "2.50" },
      { outcome: "DRAW", odds: "3.10" },
      { outcome: "AWAY", odds: "2.90" },
    ],
  })),
};
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};
export function createPerfServer(directory) {
  const root = resolve(directory);
  return createServer(async (req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    const json = (data, status = 200) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(data));
    };
    if (path === "/readyz") return json({ ready: true });
    if (path === "/api/v1/line/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
      return;
    }
    if (path === "/api/v1/line") return json(snapshot);
    if (path === "/api/v1/line/offers" && req.method === "POST")
      return json({
        offerId: "perf-offer",
        matchId: "match-1",
        outcome: "HOME",
        odds: "2.50",
        expiresAt: "2100-01-01T00:00:00Z",
      });
    if (path === "/api/v1/wallet/credits" && req.method === "POST")
      return json(
        { operationId: "perf-credit", available: "100.00", reserved: "0.00" },
        201,
      );
    if (path === "/api/v1/bets" && req.method === "POST")
      return json(
        { betId: "perf-bet", status: "accepted", amount: "1.00", odds: "2.50" },
        202,
      );
    if (path.startsWith("/api/v1/bets/") && req.method === "GET")
      return json({
        betId: "perf-bet",
        status: "accepted",
        amount: "1.00",
        odds: "2.50",
      });
    if (path === "/api/v1/wallet")
      return json({ available: "100.00", reserved: "0.00" });
    if (path === "/api/v1/wallet/operations" || path === "/api/v1/bets")
      return json({ items: [], nextCursor: null });
    if (path.startsWith("/api/"))
      return json({ code: "not_found", message: "Not found" }, 404);
    try {
      const relative = decodeURIComponent(path);
      const candidate = resolve(root, "." + relative);
      if (candidate !== root && !candidate.startsWith(root + sep))
        return json({ code: "not_found" }, 404);
      let file = candidate === root ? resolve(root, "index.html") : candidate;
      let content;
      try {
        content = await readFile(file);
      } catch (e) {
        if (e.code !== "ENOENT" || extname(file)) throw e;
        file = resolve(root, "index.html");
        content = await readFile(file);
      }
      res.writeHead(200, {
        "Content-Type": types[extname(file)] ?? "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end("Not found");
    }
  });
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (!process.env.PERF_DIST_DIR) throw new Error("PERF_DIST_DIR is required");
  createPerfServer(process.env.PERF_DIST_DIR).listen(8080, "0.0.0.0", () =>
    console.log("performance fixture ready"),
  );
}
