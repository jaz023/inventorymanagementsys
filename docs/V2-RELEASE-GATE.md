# V2.0 release gate
RC1 branch only. No main merge or production writes during development.
- Joint automated CI must pass on exact candidate commit.
- Local fixture server is NOT Google Apps Script or production storage. Single Node process only; do not expose externally.
- Real GAS test deployment must use a separate spreadsheet and explicit allowed users. Verify authenticated identity, CORS, redirects, idempotent writes, concurrency, loss of acknowledgement, data migration and both individual and group rental restrictions against the same authoritative inventory.
- Verify real certificate attachment permission and retention, real QR camera scan and physical printed labels, cross-device history.
- Backup production sheets and GAS version before migration; rehearse restore on isolated copy and reconcile all stock and rental rows. No destructive migration.
- Preserve existing inventory and ESP interface. Do not merge or deploy until every gate is evidenced and approved.

## Offline tools and isolated candidate
- Run `node backend/migration-preview-cli.cjs source.json new-report.json` on a private, complete, authorized export of `{boxes,rentals,scopeConfirmed}`. Report includes source SHA-256 and discrepancies. Exit 2 means reconciliation blocked; exit 1 means execution error. No input overwrite or network access. Never commit private exports/reports to this public repo.
- Build with `node backend/build-rc-candidate.cjs new-directory` and verify with `node backend/build-rc-candidate.cjs --verify new-directory`. CI uploads isolated artifact only. Manifest denies production readiness. Includes native GAS HTML, certificate adapter, setup, gate and offline reconciliation tool. Hashes detect accidental corruption, not malicious replacement of both payload and manifest.
- Migration preview is not migration apply. Existing production endpoints remain authoritative until explicitly approved cutover; no dual writers. Real legacy mapping, complete backup/restore and data reconciliation must be verified before enabling production.
