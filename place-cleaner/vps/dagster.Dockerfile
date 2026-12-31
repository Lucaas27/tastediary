# What Dagster runs in on the VPS: Python for Dagster, and Node for the cleaning that it starts. The code, and
# Dagster itself, are in /data/places: Docker's builds on the VPS can't look up names, so pip can't run here.
# set-up.sh --dagster builds it with the version of Node in .nvmrc. Not Alpine, because DuckDB needs glibc.
ARG NODE_VERSION
FROM node:${NODE_VERSION}-trixie-slim AS node

# The same Debian as Node's. It has certificates, which DuckDB and pip need.
FROM python:3.14.11-slim-trixie
COPY --from=node /usr/local/bin/node /usr/local/bin/node
# Stops here if one of them doesn't run, or a certificate is missing.
RUN node --version && python --version && grep -q CERTIFICATE /etc/ssl/certs/ca-certificates.crt
