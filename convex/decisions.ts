/**
 * decisions.ts — IC / governance decisions, linked to ventures.
 * Standard CRUD via makeCrud; every write emits onto the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("decisions", "decision", undefined, {
  view: "workspace.view", manage: "workspace.edit", import: "data.import",
});
