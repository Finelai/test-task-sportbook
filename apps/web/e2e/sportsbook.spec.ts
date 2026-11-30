import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test, type Page } from "@playwright/test";

const exec = promisify(execFile);
const root = fileURLToPath(new URL("../../../", import.meta.url));
const compose = [
  "compose",
  "-f",
  "compose.yaml",
  "-f",
  "apps/web/e2e/compose.yaml",
];
let project: string;
let base: string;

async function docker(...args: string[]) {
  return exec("docker", [...compose, "-p", project, ...args], {
    cwd: root,
    timeout: 100_000,
    maxBuffer: 2_000_000,
  });
}

test.beforeEach(async () => {
  project = `spa-e2e-${randomBytes(6).toString("hex")}`;
  await docker(
    "up",
    "-d",
    "--no-build",
    "--wait",
    "--wait-timeout",
    "90",
    "web",
  );
  const { stdout } = await docker("port", "web", "8080");
  base = `http://${stdout.trim()}`;
});

test.afterEach(async () => {
  if (project) await docker("down", "--volumes", "--remove-orphans");
});

async function openLine(page: Page) {
  await page.goto(base);
  await expect(page.getByTestId("line-connection")).toHaveAttribute(
    "data-state",
    "connected",
  );
  await expect(page.getByTestId("match-list").getByTestId("match")).toHaveCount(
    8,
  );
}

async function topUp(page: Page) {
  await expect(page.getByTestId("wallet-trigger-balance")).toHaveText("0.00");
  await page.getByTestId("wallet-trigger").click();
  const wallet = page.getByTestId("wallet-dialog");
  await wallet.getByTestId("credit-amount").fill("10.00");
  await wallet.getByTestId("credit-submit").click();
  await expect(wallet.getByTestId("wallet-available")).toHaveText("10.00");
  await wallet.getByTestId("wallet-close").click();
}

async function offer(page: Page) {
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/v1/line/offers") &&
      r.request().method() === "POST",
  );
  await page.getByTestId("match-list").getByTestId("outcome").first().click();
  const result = await response;
  expect(result.status()).toBe(200);
  const body = (await result.json()) as { offerId: string };
  await expect(page.getByTestId("bet-amount")).toBeVisible();
  return body.offerId;
}

async function place(page: Page) {
  await offer(page);
  await page.getByTestId("bet-amount").fill("3.00");
  await page.getByTestId("bet-submit").click();
  await expect(page.getByTestId("bet-result")).toBeVisible();
  await expect(page.getByTestId("bet-result")).toHaveAttribute(
    "data-status",
    "accepted",
  );
  await expect(page.getByTestId("wallet-trigger-balance")).toHaveText("7.00");
}

test("tops up and places a bet", async ({ page }) => {
  await openLine(page);
  await topUp(page);
  await place(page);
});

test("reconnects and requests a new offer", async ({ page }) => {
  await openLine(page);
  await topUp(page);
  await docker("stop", "line-bets");
  await expect(page.getByTestId("line-connection")).toHaveAttribute(
    "data-state",
    "reconnecting",
  );
  await docker("start", "line-bets");
  await expect(page.getByTestId("line-connection")).toHaveAttribute(
    "data-state",
    "connected",
    { timeout: 30_000 },
  );
  await expect(page.getByTestId("match-list").getByTestId("match")).toHaveCount(
    8,
  );
  const id = await offer(page);
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  const sql = `UPDATE line_state SET state = jsonb_set(state, ARRAY['offers', '${id}', 'expiresAt'], to_jsonb('2000-01-01T00:00:00Z'::text)) WHERE id=1 AND state->'offers' ? '${id}';`;
  const { stdout } = await docker(
    "exec",
    "-T",
    "postgres",
    "psql",
    "-U",
    "postgres",
    "-d",
    "line",
    "-c",
    sql,
  );
  expect(stdout).toContain("UPDATE 1");
  await page.getByTestId("bet-amount").fill("3.00");
  await page.getByTestId("bet-submit").click();
  await expect(page.getByTestId("bet-result")).toBeVisible();
  await expect(page.getByTestId("bet-result")).toHaveAttribute(
    "data-status",
    "rejected",
  );
  await expect(page.getByTestId("bet-result")).toHaveAttribute(
    "data-reason",
    "offer_expired",
  );
  let posts = 0;
  page.on("request", (request) => {
    if (request.url().endsWith("/api/v1/bets") && request.method() === "POST")
      posts++;
  });
  const newOffer = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/line/offers") &&
      response.request().method() === "POST",
  );
  await page.getByTestId("refresh-offer").click();
  const replacement = (await (await newOffer).json()) as { offerId: string };
  expect(replacement.offerId).not.toBe(id);
  await expect(page.getByTestId("bet-submit")).toBeVisible();
  expect(posts).toBe(0);
});

test("shows my bets", async ({ page }) => {
  await openLine(page);
  await topUp(page);
  await place(page);
  await page.getByTestId("nav-my-bets").click();
  await expect(page.getByTestId("bet-list-item")).toBeVisible();
  await expect(page.getByTestId("bet-list-item")).toHaveAttribute(
    "data-status",
    "accepted",
  );
  await expect(page.getByTestId("bet-list-amount")).toHaveText("3.00");
  await page.reload();
  await expect(page.getByTestId("bet-list-item")).toBeVisible();
  await expect(page.getByTestId("bet-list-item")).toHaveAttribute(
    "data-status",
    "accepted",
  );
  await page.getByTestId("nav-line").click();
  await expect(page.getByTestId("match-list")).toBeVisible();
});

test("shows wallet history", async ({ page }) => {
  await openLine(page);
  await topUp(page);
  await place(page);
  await page.getByTestId("wallet-trigger").click();
  const wallet = page.getByTestId("wallet-dialog");
  await expect(wallet.getByTestId("wallet-operation-credit")).toContainText(
    "+10.00",
  );
  await expect(wallet.getByTestId("wallet-operation-debit")).toContainText(
    "−3.00",
  );
  await wallet.getByTestId("wallet-close").click();
  await page.getByTestId("wallet-trigger").click();
  await expect(wallet.getByTestId("wallet-operation-credit")).toContainText(
    "+10.00",
  );
  await expect(wallet.getByTestId("wallet-operation-debit")).toContainText(
    "−3.00",
  );
});
