#!/bin/sh
# Writes the nginx client allowlist from ALLOWED_IPS (comma or space separated
# IPs/CIDRs). "all" opens the site to everyone. Refuses to start when unset, so
# a missing variable can never expose an instance by accident.
set -eu

out="${ALLOWLIST_FILE:-/etc/nginx/allowlist.conf}"
ips=$(printf '%s' "${ALLOWED_IPS:-}" | tr ',' ' ')

if [ -z "$(printf '%s' "$ips" | tr -d '[:space:]')" ]; then
	echo "ALLOWED_IPS is not set. Use a list of IPs/CIDRs, or \"all\"." >&2
	exit 1
fi

: > "$out"
for ip in $ips; do
	echo "allow $ip;" >> "$out"
done
echo "deny all;" >> "$out"
