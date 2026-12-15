#!/bin/sh
# Self-signed certificate for localhost, for the h2 server of serve.mjs. Chromium runs with --ignore-certificate-errors.
cd "$(dirname "$0")"
mkdir -p cert
openssl req -x509 -newkey rsa:2048 -nodes -keyout cert/key.pem -out cert/cert.pem -days 30 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost" 2>/dev/null
echo made tools/cert
