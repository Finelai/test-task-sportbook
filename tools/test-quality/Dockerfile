FROM node:24.1.0-alpine
WORKDIR /app
COPY tools/perf/package.json tools/perf/package-lock.json ./
RUN npm ci --omit=dev
COPY tools/test-quality/report.mjs tools/test-quality/import.mjs ./
USER node
ENTRYPOINT ["node", "/app/import.mjs"]
