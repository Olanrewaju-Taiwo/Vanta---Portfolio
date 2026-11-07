/**
 * diligence.ts — per-venture, per-domain due-diligence records (checklists,
 * findings, risk ratings, scores). Standard CRUD via makeCrud; every write
 * emits onto the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("diligence", "diligence", undefined, {
  view: "documents.view", manage: "documents.manage", import: "data.import",
});
