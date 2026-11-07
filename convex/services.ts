/**
 * services.ts — advisory / service engagements (client, lead, fee structure,
 * deliverables). Standard CRUD via makeCrud; every write emits onto the
 * event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("services", "service", "name", {
  view: "contacts.view", manage: "contacts.manage", import: "data.import",
});
