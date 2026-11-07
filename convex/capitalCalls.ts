/**
 * capitalCalls.ts — fund capital calls and distributions (Investor Relations).
 * Standard CRUD via makeCrud; every write emits onto the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("capitalCalls", "capital_call", undefined, {
  view: "finance.view", manage: "finance.manage", import: "data.import",
});
