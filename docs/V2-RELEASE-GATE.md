# V2.0 release gate
RC1 branch only. No main merge or production writes during development.
- Joint automated CI must pass on exact candidate commit.
- Local fixture server is NOT Google Apps Script or production storage. Single Node process only; do not expose externally.
- Real GAS test deployment must use a separate spreadsheet and explicit allowed users. Verify authenticated identity, CORS, redirects, idempotent writes, concurrency, loss of acknowledgement, data migration and both individual and group rental restrictions against the same authoritative inventory.
- Verify real certificate attachment permission and retention, real QR camera scan and physical printed labels, cross-device history.
- Backup production sheets and GAS version before migration; rehearse restore on isolated copy and reconcile all stock and rental rows. No destructive migration.
- Preserve existing inventory and ESP interface. Do not merge or deploy until every gate is evidenced and approved.
