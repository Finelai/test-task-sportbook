import pg from "pg";

const fields = [
  "buildId",
  "revision",
  "recordedAt",
  "profile",
  "fcpMs",
  "lcpMs",
  "initialJsBytes",
  "initialCssBytes",
  "initialJsGzipBytes",
  "initialCssGzipBytes",
];
const sizes = [
  "initialJsBytes",
  "initialCssBytes",
  "initialJsGzipBytes",
  "initialCssGzipBytes",
];

export function validateReport(report) {
  const invalid = (name) => {
    throw new Error(`Invalid report: ${name}`);
  };
  if (!report || typeof report !== "object" || Array.isArray(report))
    invalid("expected an object");
  if (
    Object.keys(report).some(
      (field) => !fields.includes(field) && field !== "viteBuildMs",
    ) ||
    fields.some((field) => !Object.hasOwn(report, field))
  )
    invalid("fields");
  for (const field of ["buildId", "revision", "profile"]) {
    if (typeof report[field] !== "string" || !report[field].trim())
      invalid(field);
  }
  const date = report.recordedAt;
  if (
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(date) ||
    date.startsWith("0000-")
  )
    invalid("recordedAt");
  const parsed = new Date(date);
  if (
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 19) !== date.slice(0, 19)
  )
    invalid("recordedAt");
  for (const field of ["fcpMs", "lcpMs"])
    if (
      typeof report[field] !== "number" ||
      !Number.isFinite(report[field]) ||
      report[field] <= 0
    )
      invalid(field);
  for (const field of sizes)
    if (!Number.isSafeInteger(report[field]) || report[field] < 0)
      invalid(field);
  if (
    Object.hasOwn(report, "viteBuildMs") &&
    (typeof report.viteBuildMs !== "number" ||
      !Number.isFinite(report.viteBuildMs) ||
      report.viteBuildMs <= 0)
  )
    invalid("viteBuildMs");
  return report;
}

export async function importReport(
  report,
  connectionString = process.env.BUILD_METRICS_DATABASE_URL,
) {
  validateReport(report);
  const client = new pg.Client({
    connectionString: connectionString || undefined,
    connectionTimeoutMillis: 5000,
  });
  try {
    await client.connect();
    await client.query(
      `INSERT INTO build_metrics (build_id,revision,recorded_at,recorded_at_rfc3339,profile,fcp_ms,lcp_ms,initial_js_bytes,initial_css_bytes,initial_js_gzip_bytes,initial_css_gzip_bytes,vite_build_ms)
      VALUES ($1,$2,$3::text::timestamptz,$3::text,$4,$5,$6,$7,$8,$9,$10,$11)
      ON CONFLICT (build_id) DO UPDATE SET revision=EXCLUDED.revision, recorded_at=EXCLUDED.recorded_at, recorded_at_rfc3339=EXCLUDED.recorded_at_rfc3339,
      profile=EXCLUDED.profile, fcp_ms=EXCLUDED.fcp_ms, lcp_ms=EXCLUDED.lcp_ms,
      initial_js_bytes=EXCLUDED.initial_js_bytes, initial_css_bytes=EXCLUDED.initial_css_bytes,
      initial_js_gzip_bytes=EXCLUDED.initial_js_gzip_bytes, initial_css_gzip_bytes=EXCLUDED.initial_css_gzip_bytes,
      vite_build_ms=COALESCE(EXCLUDED.vite_build_ms, build_metrics.vite_build_ms)`,
      [...fields.map((field) => report[field]), report.viteBuildMs ?? null],
    );
  } finally {
    await client.end();
  }
}
