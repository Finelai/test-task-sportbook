FROM python:3.12.14-slim

ARG CRAPPER_SHA
ENV PYTHONPATH=/opt/crapper/src \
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

COPY tools/test-quality/requirements.lock /opt/requirements.lock
RUN pip install --no-cache-dir -r /opt/requirements.lock \
    && python -c 'from tree_sitter_language_pack import download; download(["go", "typescript"])' \
    && chmod -R a+rX /opt/quality-cache /opt/crapper
COPY tools/test-quality/crap.py /opt/crap.py
WORKDIR /work
ENTRYPOINT ["python", "/opt/crap.py"]
