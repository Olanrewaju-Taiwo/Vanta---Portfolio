/**
 * fundraising.ts — capital-raise rounds per venture (target, raised,
 * probability, expected close). Standard CRUD via makeCrud; every write
 * emits onto the event bus.
 */
import { makeCrud } from "./lib_crud";

export const { list, add, update, remove, bulkImport } = makeCrud("fundraising", "fundraising_round", undefined, {
  view: "finance.view", manage: "finance.manage", import: "data.import",
});
