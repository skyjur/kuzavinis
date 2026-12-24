# Releases

Production releases are triggered when a pull request updates both `VERSION` and this file and is merged into `main`. Normal feature and fix merges do not deploy to production until a release PR bumps `VERSION`.

## 0.1.1

- Baseline release tracked via `VERSION` and `RELEASES.md`.
- Build output (`docs/`) is generated in CI rather than committed to `main`.
- Pull request previews deploy per commit to Surge.sh (`kuzavinis-pr-<number>-<short-sha>.surge.sh`).
