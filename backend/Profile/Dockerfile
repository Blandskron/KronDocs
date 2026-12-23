FROM python:3.12-alpine@sha256:bc21b0346f531d55bcf3759f1f03df668fa0f0ba6bb1f5fa50f395f9dd680ea7 AS base

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

WORKDIR /app

RUN apk upgrade --no-cache

COPY requirements.txt .
RUN apk add --no-cache libjpeg-turbo zlib libwebp libwebpdemux libwebpmux \
    && apk add --no-cache --virtual .pillow-build build-base zlib-dev jpeg-dev libwebp-dev \
    && pip install --no-cache-dir -r requirements.txt \
    && apk del .pillow-build \
    && python -c "from PIL import features; assert all(features.check(c) for c in ('jpg', 'zlib', 'webp'))"
RUN python -m pip install --no-cache-dir pip==26.3

COPY app ./app

FROM base AS test
COPY requirements-test.txt .
RUN pip install --no-cache-dir -r requirements-test.txt
COPY tests ./tests
CMD ["python", "-m", "pytest", "-q", "-p", "no:cacheprovider", "tests"]

FROM base AS audit
# Include the installed version of direct URL builds in both inventories.
RUN python -m pip list --format=freeze > /tmp/runtime-packages.txt
RUN python -m pip install --no-cache-dir pip-audit==2.10.1
# PyPI cannot resolve unreleased versions. Require OSV coverage as well.
CMD ["sh", "-ec", "audit() { pip-audit --disable-pip --no-deps --cache-dir /tmp/pip-audit-cache -r /tmp/runtime-packages.txt \"$@\"; }; audit --strict --vulnerability-service osv && audit"]

FROM base AS runtime

RUN python -m pip check && python -m pip uninstall -y pip && rm -rf /usr/local/lib/python3.12/ensurepip
USER 10008:10008
EXPOSE 8000

CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--limit-concurrency", "32"]
