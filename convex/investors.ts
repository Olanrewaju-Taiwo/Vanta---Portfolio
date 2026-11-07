/**
 * investors.ts — Investor & Partner database (LPs, GPs, DFIs, strategic
 * partners, regulators, co-builders). Standard CRUD via makeCrud; every
 * write emits onto the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("investors", "investor", "name", {
  view: "contacts.view", manage: "contacts.manage", import: "data.import",
});
