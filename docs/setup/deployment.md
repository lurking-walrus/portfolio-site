# Deployment (portable static export)

`pnpm build` writes the complete deployable site to `out/`. There is no Next.js
server artifact and no request-time application compute.

## Production today: Cloudflare Worker

`infra/cloudflare` is what serves akaiserauer.com until the owner cuts over to
AWS (below). `.github/workflows/cloudflare-deploy.yml` runs `wrangler deploy`
after CI passes on `main`:

```bash
pnpm build
cd infra/cloudflare && npx wrangler deploy
```

No environment variables are required — the canonical URL defaults to
`https://akaiserauer.com` in `src/env.ts`. Set `NEXT_PUBLIC_APP_URL` only
if that ever changes.

`infra/cloudflare/worker.js` applies the production security headers (CSP,
HSTS, frame options, MIME, referrer, DNS-prefetch, permissions) that Next.js
cannot emit in static-export mode, 301s `www` and the old domain to the apex,
and sets `image/png` on the two extensionless metadata images. See
[`infra/cloudflare/README.md`](../../infra/cloudflare/README.md).

## Next: AWS S3/CloudFront (`infra/aws`)

Target: Lurking Walrus account (CloudFront works there since
2026-09-03). The stack was **never applied**: its only run (2026-08-15) was a
plan, against the old Applications account, which is now empty. Cloudflare
keeps DNS and registration only.

What the stack holds:

| Piece | Resource |
| --- | --- |
| Private bucket `portfolio-site-<AWS_ACCOUNT_ID>`, no public access, CloudFront-only via OAC | `main.tf` |
| Distribution, aliases `akaiserauer.com`, `www.akaiserauer.com`, `andrewkaiserauer.com`, `www.andrewkaiserauer.com` | `main.tf` |
| Security headers (same set as the Worker) | response-headers policy in `main.tf` |
| Clean URLs; www and andrewkaiserauer.com -> apex 301 | viewer-request function `rewrite.js` |
| 403/404 -> `/404.html` with status 404 | `custom_error_response` in `main.tf` |
| ACM certificate in us-east-1 (all four names), DNS-validated in each name's zone | `dns.tf` |
| Validation CNAMEs and, at cutover, the apex and www CNAMEs (DNS-only) | `dns.tf`, Cloudflare provider |

`.github/workflows/aws-deploy.yml` deploys it. It is inert until switched on:

- `workflow_dispatch` (plan or apply) always works.
- The push-to-main path (after CI, like the Worker workflow) runs only when the
  Actions variable `AWS_EDGE_ENABLED` is `true`.
- The apex/www CNAMEs are created only when `AWS_EDGE_DNS_CUTOVER` is `true`.
  Setting it also stops `cloudflare-deploy.yml`.

### Cutover, in order (owner)

1. **DNS token.** Create a Cloudflare API token with `Zone > DNS > Edit` on the
   `akaiserauer.com` zone only (no Workers, no account permissions). Store it as
   the org secret `CLOUDFLARE_DNS_API_TOKEN`, shared with this repository. Add
   the zone ids as repository variables `CLOUDFLARE_ZONE_ID` (akaiserauer.com) and `CLOUDFLARE_LEGACY_ZONE_ID` (andrewkaiserauer.com). The org DNS token covers both zones.
2. **State bucket.** Once, by the owner:
   `aws s3api create-bucket --bucket portfolio-site-tofu-state-<AWS_ACCOUNT_ID> --region us-west-2 --create-bucket-configuration LocationConstraint=us-west-2`,
   then enable versioning, AES-256 default encryption and the public-access
   block on it.
3. **Deploy role.** `portfolio-site-github-deploy` does not exist. Create it in
   Lurking-Walrus/gh-automation-private (`infra/aws-app-roles/portfolio-site/`) with
   the settings in the PR that introduced this stack. Its ARN is
   the repository secret `AWS_DEPLOY_ROLE_ARN`, and the account id is
   `AWS_ACCOUNT_ID`; both stay out of this public repository.
4. **Plan, then apply** with **AWS static deploy** (`workflow_dispatch`, `main`).
   The first apply creates the bucket, certificate (and its validation CNAMEs),
   distribution, then uploads `out/`.
5. **Test** through the `cloudfront.net` domain in the apply log. The verify
   step also checks the production hostnames against the distribution
   (`--resolve`), so the alias, the certificate and the www redirect are proven
   before DNS moves.
6. **Cut over.** Set `AWS_EDGE_DNS_CUTOVER=true` (this stops Worker deploys, which
   would otherwise re-attach the domains), remove the `akaiserauer.com` and
   `www.akaiserauer.com` custom domains from `portfolio-edge`, remove the two
   `andrewkaiserauer.com` routes and delete that zone's existing proxied apex
   and www records (Cloudflare will not create a CNAME over them), then dispatch
   **apply** to create the CNAMEs. Expect a short gap between removing the
   Worker domains and the CNAMEs resolving; do not merge in between.
7. **Turn on auto-deploy.** Set `AWS_EDGE_ENABLED=true`.
8. After the observation window, delete the Worker and `infra/cloudflare`,
   `cloudflare-deploy.yml` and `scripts/verify-cloudflare-static.sh`, and remove
   the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets.

The profile uses an unversioned private bucket, AES-256 S3 encryption, signed
OAC requests, `PriceClass_100`, a five-minute HTML default, immutable hashed
assets, no query strings in cache keys, and one viewer-request CloudFront
Function. It deliberately omits Lambda, Lambda@Edge, WAF, access-log delivery,
Origin Shield, and provisioned capacity to avoid standing charges at this site's
traffic level.

## Post-deploy checklist

1. `https://akaiserauer.com` loads with a valid certificate; `www` redirects.
2. `/resume.pdf` serves the real resume (replace the committed placeholder).
3. OG card renders (paste the URL into a LinkedIn/Slack preview).
4. `robots.txt` and `sitemap.xml` reference the production domain.
5. The CSP, HSTS, frame, MIME, referrer, DNS-prefetch, and permissions headers
   match the policy in `infra/cloudflare/worker.js` and `infra/aws/main.tf`.
6. The S3 origin rejects direct unauthenticated requests (once the AWS profile
   is live).
7. CloudFront metrics show requests on the AWS distribution for the observation
   window before the Cloudflare Worker is deleted.

## CI

`.github/workflows/ci.yml` runs Biome, `tsc`, Vitest, and the static export via
`pnpm build` on every push/PR. `src/deployment-config.test.ts` and
`src/aws-deployment-config.test.ts` prevent the export mode and the security
header policy from drifting across `infra/cloudflare/worker.js` and
`infra/aws/main.tf`. E2E runs locally only
([ADR-0008](../adr/0008-e2e-local-only.md)).
