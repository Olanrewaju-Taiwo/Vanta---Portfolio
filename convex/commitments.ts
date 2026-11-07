/**
 * commitments.ts — LP commitments per fundraising round (soft → funded).
 * Standard CRUD via makeCrud; every write emits onto the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("commitments", "commitment", undefined, {
  view: "finance.view", manage: "finance.manage", import: "data.import",
});
