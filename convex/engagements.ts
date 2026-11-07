/**
 * engagements.ts — meetings / touchpoints with investors and partners,
 * linked to ventures. Standard CRUD via makeCrud; every write emits onto
 * the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("engagements", "engagement", undefined, {
  view: "contacts.view", manage: "contacts.manage", import: "data.import",
});
