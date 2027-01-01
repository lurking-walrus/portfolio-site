# ADR-0025: Run Playwright E2E nightly, not on every pull request

- Status: Proposed
- Date: 2027-01-01

## Context

[ADR-0008](./0008-e2e-local-only.md) kept E2E local and allowed a nightly
workflow as a per-project choice. A suite that runs only by hand lets
regressions go unnoticed.

## Decision

Run the suite once a night, and on demand, through the shared
`lurking-walrus/gh-automation` `e2e-nightly.yml` workflow. It tests the static
export from `pnpm build`, served by `e2e/static-server.mjs` with the CloudFront
rewrite function. It is never a merge gate, and `pnpm e2e` locally still uses
the dev server.

## Consequences

- A regression shows within a day without slowing pull requests.
- The Playwright image's version must match `@playwright/test`; after an update
  of that package the nightly fails until the shared image is updated.
- The logs and the failure report of this public repository are public.
