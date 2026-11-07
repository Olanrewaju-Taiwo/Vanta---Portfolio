/**
 * automations.ts — user-defined notification/automation rules matched against
 * every event emitted on the bus (see lib_crud.emitEvent). Standard CRUD via
 * makeCrud; rule changes themselves emit events too.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("automations", "automation", undefined, {
  view: "settings.manage", manage: "settings.manage", import: "data.import",
});
