# What Dagster runs in on the VPS: Python for Dagster, and Node for the cleaning that it starts. The code, and
# Dagster itself, are in /data/places: Docker's builds on the VPS can't look up names, so pip can't run here.
# set-up.sh --dagster builds it with the version of Node in .nvmrc. Not Alpine, because DuckDB needs glibc.
ARG NODE_VERSION
# By digest, as in Dockerfile. Change them together.
FROM node:${NODE_VERSION}-trixie-slim@sha256:ae91dcc111a68c9d2d81ff2a17bda61be126426176fde6fe7d08ab13b7f50573 AS node

# The same Debian as Node's. It has certificates, which DuckDB and pip need.
FROM python:3.14.11-slim-trixie@sha256:6d1ef73b35eb9aa9e2e268517bc82e2e8ec7a74dbac397b46c70b020331084d0
ARG NODE_VERSION
COPY --from=node /usr/local/bin/node /usr/local/bin/node
# Stops here if one of them doesn't run, or a certificate is missing.
RUN test "$(node --version)" = "v$NODE_VERSION" && python --version && grep -q CERTIFICATE /etc/ssl/certs/ca-certificates.crt
