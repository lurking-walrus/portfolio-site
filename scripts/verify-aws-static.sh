#!/usr/bin/env bash
set -euo pipefail

: "${STAGING_ORIGIN:?Set STAGING_ORIGIN to the CloudFront origin, including https://}"
: "${S3_ORIGIN:?Set S3_ORIGIN to the regional S3 origin, including https://}"

direct_status="$(curl --silent --show-error --output /dev/null --write-out '%{http_code}' "${S3_ORIGIN}/index.html")"
test "$direct_status" = "403"

for route in / /writing/agent-guardrails /robots.txt /sitemap.xml /icon /opengraph-image; do
	status="$(curl --fail-with-body --silent --show-error --output /dev/null --write-out '%{http_code}' "${STAGING_ORIGIN}${route}")"
	test "$status" = "200"
done

headers="$(curl --fail --silent --show-error --dump-header - --output /dev/null "${STAGING_ORIGIN}/")"
grep -qi '^content-security-policy:' <<<"$headers"
grep -qi '^strict-transport-security: max-age=63072000; includesubdomains; preload' <<<"$headers"
grep -qi '^x-content-type-options: nosniff' <<<"$headers"
grep -qi '^x-frame-options: DENY' <<<"$headers"
grep -qi '^referrer-policy: strict-origin-when-cross-origin' <<<"$headers"
grep -qi '^permissions-policy: camera=(), microphone=(), geolocation=()' <<<"$headers"
grep -qi '^x-dns-prefetch-control: on' <<<"$headers"

for route in /icon /opengraph-image; do
	content_type="$(curl --fail --silent --show-error --head "${STAGING_ORIGIN}${route}" | tr -d '\r' | awk -F': ' 'tolower($1) == "content-type" { print tolower($2) }')"
	test "$content_type" = "image/png"
done

# Custom-domain checks (VERIFY_ALIASES=true). The production hostnames are
# pinned to the distribution's own addresses with --resolve, so this proves the
# alias, the ACM certificate and the www redirect work before DNS points there.
if [ "${VERIFY_ALIASES:-}" = "true" ]; then
	canonical="${CANONICAL_HOST:-akaiserauer.com}"
	edge_host="${STAGING_ORIGIN#https://}"
	edge_ip="$(getent hosts "$edge_host" | awk 'NR == 1 { print $1 }')"
	test -n "$edge_ip"

	apex_status="$(curl --silent --show-error --resolve "${canonical}:443:${edge_ip}" --output /dev/null --write-out '%{http_code}' "https://${canonical}/")"
	test "$apex_status" = "200"

	# www -> apex, 301, path and query preserved (what the Worker did).
	redirect="$(curl --silent --show-error --resolve "www.${canonical}:443:${edge_ip}" --output /dev/null --write-out '%{http_code} %{redirect_url}' "https://www.${canonical}/writing/agent-guardrails?x=1")"
	test "$redirect" = "301 https://${canonical}/writing/agent-guardrails?x=1"

	# Unknown pages are a real 404, as with the Worker's 404-page handling.
	# The previous domain keeps working: 301 to the canonical host.
	legacy="${LEGACY_HOST:-andrewkaiserauer.com}"
	for legacy_host in "$legacy" "www.${legacy}"; do
		legacy_redirect="$(curl --silent --show-error --resolve "${legacy_host}:443:${edge_ip}" --output /dev/null --write-out '%{http_code} %{redirect_url}' "https://${legacy_host}/writing/agent-guardrails?x=1")"
		test "$legacy_redirect" = "301 https://${canonical}/writing/agent-guardrails?x=1"
	done

	missing_status="$(curl --silent --show-error --resolve "${canonical}:443:${edge_ip}" --output /dev/null --write-out '%{http_code}' "https://${canonical}/no-such-page")"
	test "$missing_status" = "404"
fi
