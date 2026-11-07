/**
 * lpReports.ts — periodic LP reporting packs (Investor Relations).
 * Standard CRUD via makeCrud; every write emits onto the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("lpReports", "lp_report", undefined, {
  view: "reports.view", manage: "reports.manage", import: "data.import",
});
