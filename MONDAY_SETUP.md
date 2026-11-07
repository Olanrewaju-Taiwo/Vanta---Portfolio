# Monday.com intake setup

The Monday webhook remains the fast path for new and updated form items. The
Convex scheduled reconciliation is a backstop that scans the configured board
every 15 minutes and imports any items missed by webhook delivery. Both paths
use the same idempotent importer, so syncing an item already received by the
webhook does not create a duplicate.

Configure these environment variables on the **production Convex deployment**:

- `MONDAY_API_TOKEN` — a Monday API token with read access to the board.
- `MONDAY_BOARD_ID` — the numeric ID of the board that receives submissions.
- `MONDAY_WEBHOOK_SECRET` — the shared secret used by the existing webhook.

Set them using the Convex CLI while targeting the production deployment. Do not
commit the token or webhook secret to the repository.

The webhook URL is:

```text
https://<production-deployment>.convex.site/integrations/monday?secret=<MONDAY_WEBHOOK_SECRET>
```

In the Monday board's webhook integration, register both item-created and
column-value-changed events so a form item is imported even when Monday writes
its answers after creating the item.

Super admins can also use **Team Access → Sync Monday now** to run a
reconciliation immediately. The scheduled job and manual action report missing
or inaccessible board configuration as an error rather than silently
pretending the sync succeeded.
