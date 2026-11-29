/**
 * RETIRED (Dec-2026, customer registry v2).
 *
 * This script used the old phone key and gross totals; running it would undo
 * the registry fixes. Rebuilding is now done by the app itself:
 *
 *   Super-admin → Customers → Rebuild (dry run first), or
 *   POST /api/super-admin/customers/rebuild { "dryRun": true, "companyId": 3 }
 *
 * It recomputes every person from contacts + orders with the shared sales
 * definition, merges old-format duplicate rows and prunes orphans.
 */
console.error('Retired — use Super-admin → Customers → Rebuild (POST /api/super-admin/customers/rebuild).');
process.exit(1);
