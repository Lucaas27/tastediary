# What place-cleaner runs in on the VPS. It holds only Node: the code and its packages are in /data/places.
# set-up.sh builds it with the version in .nvmrc. Not Alpine, because DuckDB needs glibc.
ARG NODE_VERSION
FROM node:${NODE_VERSION}-trixie-slim

# DuckDB reads Overture over https, and the slim image has no certificates for that.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
