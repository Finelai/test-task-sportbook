import pg from "pg";
const url = process.env.BUILD_METRICS_DATABASE_URL;
if (!url) throw new Error("BUILD_METRICS_DATABASE_URL is required");
const deadline = Date.now() + 30000;
let lastError;
while (Date.now() < deadline) {
  const client = new pg.Client({
    connectionString: url,
    connectionTimeoutMillis: 2000,
  });
  try {
    await client.connect();
    await client.query("SELECT 1 FROM build_metrics LIMIT 1");
    await client.end();
    console.log("Build metrics database ready");
    process.exit(0);
  } catch (error) {
    lastError = error;
    await client.end().catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
console.error(`Build metrics database not ready: ${lastError?.message}`);
process.exit(1);
