# What place-cleaner runs in on the VPS. It holds only Node: the code and its packages are in /data/places.
# set-up.sh builds it with the version in .nvmrc. Not Alpine, because DuckDB needs glibc.
ARG NODE_VERSION
FROM node:${NODE_VERSION}-trixie-slim

# DuckDB reads Overture over https, and the slim image has no certificates for that. They come from Node and
# not from apt-get, because Docker's builds on the VPS can't look up names, though its containers can.
RUN mkdir -p /etc/ssl/certs \
  && node -e 'console.log(tls.rootCertificates.join("\n"))' > /etc/ssl/certs/ca-certificates.crt \
  && grep -q CERTIFICATE /etc/ssl/certs/ca-certificates.crt
