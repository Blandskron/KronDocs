FROM python:3.12-slim@sha256:5e2bdb1b0d542d5039cffb8181c65930093949194a65c365dfb1b0fe13a4fa5b AS base
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
WORKDIR /app
RUN apt-get update && apt-get upgrade -y --no-install-recommends && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN apt-get update \
    && apt-get install -y --no-install-recommends libjpeg62-turbo zlib1g \
    && apt-get install -y --no-install-recommends build-essential libjpeg62-turbo-dev zlib1g-dev \
    && pip install --no-cache-dir -r requirements.txt \
    && apt-get purge -y --auto-remove build-essential libjpeg62-turbo-dev zlib1g-dev \
    && rm -rf /var/lib/apt/lists/*
RUN python -m pip install --no-cache-dir pip==26.3
COPY app ./app

FROM base AS test
COPY requirements-test.txt .
RUN pip install --no-cache-dir -r requirements-test.txt
COPY tests ./tests
COPY pytest.ini .
CMD ["python", "-m", "pytest", "-q", "-p", "no:cacheprovider", "tests"]

FROM base AS audit
# Include the installed version of direct URL builds in both inventories.
RUN python -m pip list --format=freeze --exclude pip > /tmp/runtime-packages.txt
RUN python -m pip install --no-cache-dir pip-audit==2.10.1
# PyPI cannot resolve unreleased versions. Require OSV coverage as well.
CMD ["sh", "-ec", "audit() { pip-audit --disable-pip --no-deps --cache-dir /tmp/pip-audit-cache -r /tmp/runtime-packages.txt \"$@\"; }; audit --strict --vulnerability-service osv && audit"]

FROM base AS runtime
RUN python -m pip check && python -m pip uninstall -y pip && rm -rf /usr/local/lib/python3.12/ensurepip
USER 10009:10009
EXPOSE 8000
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--limit-concurrency", "32"]
