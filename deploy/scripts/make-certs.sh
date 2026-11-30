#!/bin/sh
# Creates a private certificate authority and TLS certificates for the
# internal Postgres and Redis containers, once. Re-runs keep existing files.
set -eu
cd /tls
if [ -f ca.crt ] && [ -f postgres.crt ] && [ -f redis.crt ]; then
  echo "TLS certificates already exist"
  exit 0
fi
command -v openssl >/dev/null || apk add --no-cache openssl >/dev/null

openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
  -subj "/CN=airmax-internal-ca" \
  -keyout ca.key -out ca.crt 2>/dev/null

issue() {
  name="$1"
  openssl req -newkey rsa:2048 -nodes -subj "/CN=$name" \
    -keyout "$name.key" -out "$name.csr" 2>/dev/null
  printf "subjectAltName=DNS:%s\n" "$name" > "$name.ext"
  openssl x509 -req -in "$name.csr" -CA ca.crt -CAkey ca.key \
    -CAcreateserial -days 3650 -extfile "$name.ext" -out "$name.crt" 2>/dev/null
  rm -f "$name.csr" "$name.ext"
}
issue postgres
issue redis

# Each server reads its own key: postgres runs as uid 70, redis as uid 999
# in their Alpine images. The CA key never leaves this volume.
chown 70:70 postgres.key && chmod 600 postgres.key
chown 999:999 redis.key && chmod 600 redis.key
chmod 644 ca.crt postgres.crt redis.crt
chmod 600 ca.key
echo "TLS certificates created"
