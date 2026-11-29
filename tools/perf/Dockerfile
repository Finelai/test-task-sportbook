FROM node:22.22.0-alpine
WORKDIR /app
COPY tools/perf/package.json tools/perf/package-lock.json ./
RUN npm ci --omit=dev
COPY tools/perf/report.mjs tools/perf/import.mjs ./
USER node
ENTRYPOINT ["node", "/app/import.mjs"]
