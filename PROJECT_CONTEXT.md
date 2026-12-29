# Project context

What the code, README, ADRs and workflows in this repository show. "Unknown"
means nothing here records it; don't fill it in by assumption. This repository is
public: keep private and account-specific details out of this file.

## Ownership and purpose

- **Project owner:** the repository owner, whose portfolio this is
- **Technical owner:** unknown
- **Purpose and intended users:** a personal portfolio site with resume and
  research papers, served as a fully static export
  ([`README.md`](./README.md), [`CLAUDE.md`](./CLAUDE.md)). The intended audience
  is not stated.
- **Primary value / success measure:** unknown
- **Lifecycle:** production

## Data and security

- **Data classification:** public: everything under `src/content/` and `public/`
  is published
- **Sensitive data handled:** none collected: no auth, database, forms or cookies
  ([`docs/security.md`](./docs/security.md)). The published content is personal
  career information.
- **Systems of record:** `src/content/career.ts` (career facts),
  `src/content/portfolio.ts` (site content), the PDFs in `public/research/`
  (research papers)
- **Authentication / authorization boundary:** none on the site; changes are
  controlled by repository access
- **Security and privacy runbooks:** [`SECURITY.md`](./SECURITY.md),
  [`docs/security.md`](./docs/security.md)

## Authority boundaries

- **Approved external actions:** merging to `main` publishes the site once CI
  passes
- **Actions requiring explicit owner approval:** adding or changing biographical
  facts (they come from the owner only) and turning on the AWS cutover
  ([`docs/setup/deployment.md`](./docs/setup/deployment.md)). Other approval
  limits: unknown.
- **Production change path:** pull request, then CI on `main`, then
  [`cloudflare-deploy.yml`](./.github/workflows/cloudflare-deploy.yml). The
  replacement, [`aws-deploy.yml`](./.github/workflows/aws-deploy.yml), stays off
  for pushes until `AWS_EDGE_ENABLED` is `true`. Cutover and rollback:
  [`docs/setup/deployment.md`](./docs/setup/deployment.md)
- **Incident owner and escalation path:** unknown

## Non-negotiable product rules

- Every route stays statically generated: no database, auth or CMS.
- Never invent or embellish a biographical fact, metric, employer, title or
  credential.
- No phone number on the site.
- `public/resume.pdf` is generated from `src/content/career.ts`, never edited by
  hand; only the published cut goes under `public/`.
- Every number on a research page appears in its PDF.

## Project-specific verification

- **Required checks:** `pnpm verify` runs locally what CI runs;
  [`ci.yml`](./.github/workflows/ci.yml),
  [`lockfile.yml`](./.github/workflows/lockfile.yml) and
  [`deploy-guards.yml`](./.github/workflows/deploy-guards.yml) run on pull requests
- **Production verification:** the deploy workflow runs
  `scripts/verify-cloudflare-static.sh`; after an AWS cutover,
  `scripts/verify-aws-static.sh`. No observation period is recorded.
- **Known risks / active constraints:** the Cloudflare Worker is legacy and is
  not to be extended ([`CLAUDE.md`](./CLAUDE.md)); outbound links are checked
  weekly because they can rot
