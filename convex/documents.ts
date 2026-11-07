/**
 * documents.ts — document vault records (contracts, LPAs, tax docs, board
 * packs), optionally linked to a venture. Standard CRUD via makeCrud; every
 * write emits onto the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("documents", "document", "name", {
  view: "documents.view", manage: "documents.manage", import: "data.import",
});
