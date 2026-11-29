# ADR-0023: Serve akaiserauer.com from S3 + CloudFront

- Status: Proposed
- Date: 2026-11-29
- Supersedes: the hosting half of [ADR-0018](./0018-portable-static-export.md)
  (the static export itself stands)

## Context

The owner is standardizing on AWS for hosting, delivery and storage, with
Cloudflare kept for DNS and registration. The Cloudflare Worker `portfolio-edge`
was a stand-in for CloudFront while AWS refused to create distributions. That
gate has cleared in the Lurking Walrus account (410536315347, since
2026-09-03). `infra/aws` was planned once (2026-08-15, against the now-empty
Applications account) and never applied.

## Decision

Serve both hostnames from the existing S3 + CloudFront + OAC profile in
410536315347: an ACM certificate in us-east-1 validated through Cloudflare DNS,
DNS-only CNAMEs for the apex and www, and the Worker's redirect and header
behaviour moved into a CloudFront Function and a response-headers policy. The
deploy runs after CI on `main`, like the Worker workflow, but only once the
`AWS_EDGE_ENABLED` variable is set; the CNAMEs and the Worker's retirement wait
for `AWS_EDGE_DNS_CUTOVER`, because Cloudflare refuses a record on a name a
Worker custom domain holds. The DNS token is a separate, DNS-edit-only secret
(`CLOUDFLARE_DNS_API_TOKEN`), so the Worker-capable token can be removed.

## Consequences

- One more thing the owner applies by hand the first time (role, state bucket,
  first apply); steps are in `docs/setup/deployment.md`.
- `andrewkaiserauer.com` and www are aliases on the same certificate and
  distribution; the viewer-request function 301s them to the apex, so the old
  domain keeps working after the Worker is deleted. Its DNS is managed in its
  own zone (`CLOUDFLARE_LEGACY_ZONE_ID`) with the same DNS-edit token.
- Removing the Worker custom domains and creating the CNAMEs leaves a short
  window with no record; do it in one sitting.
