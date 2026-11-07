/**
 * actions.ts — follow-up actions / tasks generated from decisions and meetings.
 * Standard CRUD via makeCrud; every write emits onto the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("actions", "action", undefined, {
  view: "workspace.view", manage: "workspace.edit", import: "data.import",
});
