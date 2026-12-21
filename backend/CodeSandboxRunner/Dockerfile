FROM denoland/deno:debian-2.2.12

WORKDIR /app

COPY server.ts health.ts ./

RUN test -x /bin/deno

USER 10020:10020
EXPOSE 8090

ENV DENO_DIR=/tmp/deno
HEALTHCHECK --interval=15s --timeout=3s --retries=3 CMD ["deno", "run", "--no-prompt", "--allow-net=127.0.0.1:8090", "health.ts"]
CMD ["deno", "run", "--no-prompt", "--no-remote", "--no-npm", "--allow-net=0.0.0.0:8090", "--allow-run=/bin/deno", "--allow-env=CODE_SANDBOX_TIMEOUT_MS,SANDBOX_INTERNAL_TOKEN", "server.ts"]
