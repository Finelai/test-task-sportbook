ARG GO_VERSION
ARG NODE_VERSION
FROM golang:${GO_VERSION} AS go
FROM node:${NODE_VERSION}-bookworm-slim AS node
FROM python:3.12.14-slim

ARG CRAPPER_SHA
ARG MUTATOR_SHA
ARG DRYER_SHA
ENV PYTHONPATH=/opt/dryer/src:/opt/mutator/src:/opt/crapper/src \
    PATH=/usr/local/go/bin:/usr/local/bin:$PATH \
    GOMODCACHE=/opt/go-modcache \
    GOCACHE=/tmp/go-cache \
    GOPROXY=off \
    GOTOOLCHAIN=local \
    XDG_CACHE_HOME=/opt/quality-cache \
    PYTHONDONTWRITEBYTECODE=1

RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && test -n "$CRAPPER_SHA" \
    && git init -q /opt/crapper \
    && git -C /opt/crapper remote add origin https://github.com/unclebob/crapper.git \
    && git -C /opt/crapper fetch -q --depth 1 origin "$CRAPPER_SHA" \
    && git -C /opt/crapper checkout -q --detach FETCH_HEAD \
    && test "$(git -C /opt/crapper rev-parse HEAD)" = "$CRAPPER_SHA" \
    && rm -rf /opt/crapper/.git

RUN test -n "$MUTATOR_SHA" \
    && git init -q /opt/mutator \
    && git -C /opt/mutator remote add origin https://github.com/unclebob/mutator.git \
    && git -C /opt/mutator fetch -q --depth 1 origin "$MUTATOR_SHA" \
    && git -C /opt/mutator checkout -q --detach FETCH_HEAD \
    && test "$(git -C /opt/mutator rev-parse HEAD)" = "$MUTATOR_SHA" \
    && rm -rf /opt/mutator/.git

RUN test -n "$DRYER_SHA" \
    && git init -q /opt/dryer \
    && git -C /opt/dryer remote add origin https://github.com/unclebob/dryer.git \
    && git -C /opt/dryer fetch -q --depth 1 origin "$DRYER_SHA" \
    && git -C /opt/dryer checkout -q --detach FETCH_HEAD \
    && test "$(git -C /opt/dryer rev-parse HEAD)" = "$DRYER_SHA" \
    && rm -rf /opt/dryer/.git

COPY --from=go /usr/local/go /usr/local/go
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s /usr/local/lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s /usr/local/lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx
COPY go.mod go.sum /opt/project/
RUN cd /opt/project && GOPROXY=https://proxy.golang.org,direct go mod download \
    && chmod -R a+rX /opt/go-modcache
COPY apps/web/package.json apps/web/package-lock.json /opt/web/
RUN npm ci --prefix /opt/web

COPY tools/test-quality/requirements.lock /opt/requirements.lock
RUN pip install --no-cache-dir -r /opt/requirements.lock \
    && python -c 'from tree_sitter_language_pack import download; download(["go", "typescript"])' \
    && chmod -R a+rX /opt/quality-cache /opt/crapper
COPY tools/test-quality/crap.py tools/test-quality/mutation.py tools/test-quality/duplication.py /opt/
WORKDIR /work
ENTRYPOINT ["python", "/opt/crap.py"]
