// Lighthouse CI 0.16.1 / Lighthouse 13.6.0, Chromium 141.0.7390.37.
module.exports = {
  ci: {
    collect: {
      numberOfRuns: 3,
      settings: {
        onlyCategories: ["performance"],
        formFactor: "mobile",
        screenEmulation: {
          mobile: true,
          width: 360,
          height: 640,
          deviceScaleFactor: 2.625,
          disabled: false,
        },
        throttlingMethod: "simulate",
        throttling: {
          rttMs: 150,
          throughputKbps: 1638.4,
          cpuSlowdownMultiplier: 4,
        },
        maxWaitForLoad: 45000,
        chromeFlags:
          "--no-sandbox --disable-dev-shm-usage --disable-background-networking",
      },
    },
  },
};
