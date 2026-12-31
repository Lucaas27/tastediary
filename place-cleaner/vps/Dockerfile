# What place-cleaner runs in on the VPS. It holds only Node: the code and its packages are in /data/places.
# set-up.sh builds it with the version in .nvmrc. Not Alpine, because DuckDB needs glibc.
ARG NODE_VERSION
# By digest, so that nobody can put another image under the same name. Docker then ignores the version, so change
# them together with .nvmrc: `docker buildx imagetools inspect node:VERSION-trixie-slim` shows the digest.
FROM node:${NODE_VERSION}-trixie-slim@sha256:ae91dcc111a68c9d2d81ff2a17bda61be126426176fde6fe7d08ab13b7f50573
ARG NODE_VERSION
RUN test "$(node --version)" = "v$NODE_VERSION"

# DuckDB reads Overture over https, and the slim image has no certificates for that. They come from Node and
# not from apt-get, because Docker's builds on the VPS can't look up names, though its containers can.
RUN mkdir -p /etc/ssl/certs \
  && node -e 'console.log(tls.rootCertificates.join("\n"))' > /etc/ssl/certs/ca-certificates.crt \
  && grep -q CERTIFICATE /etc/ssl/certs/ca-certificates.crt
