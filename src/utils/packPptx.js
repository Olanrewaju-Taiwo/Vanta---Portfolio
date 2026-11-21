/**
 * utils/packPptx.js — client-side PowerPoint export for MPR and Board packs.
 *
 * What goes on each slide is decided by packToPptxModel (convex/reportPacksLib,
 * unit-tested); this file only draws it in the Trium house layout: white
 * slides, an orange (#FF6A13) rule and accents, a title slide, one slide per
 * section and a closing metrics-table slide. pptxgenjs is imported on demand
 * so it stays out of the main bundle.
 *
 * Note: an uploaded PowerPoint master on the template version is kept for
 * reference; pptxgenjs cannot load a .pptx as a master, so the house layout
 * here is defined in code.
 */
import { packToPptxModel, TRIUM_ORANGE } from "../../convex/reportPacksLib.ts";

const INK = "141414";
const MUTED = "6B6862";
const FONT = "Lato";

function tableRows(header, rows) {
  const head = header.map((h, i) => ({
    text: h,
    options: { bold: true, color: "FFFFFF", fill: { color: TRIUM_ORANGE }, align: i === header.length - 1 ? "right" : "left" },
  }));
  const body = rows.map((r) => r.map((c, i) => ({ text: String(c ?? ""), options: { color: INK, align: i === r.length - 1 ? "right" : "left" } })));
  return [head, ...body];
}

/** Build the deck and trigger the browser download. Resolves to the file name. */
export async function exportPackPptx(pack) {
  const model = packToPptxModel(pack);
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 13.33 x 7.5 in
  pptx.company = "Trium Limited";
  pptx.title = model.title;

  pptx.defineSlideMaster({
    title: "TRIUM",
    background: { color: "FFFFFF" },
    objects: [
      { rect: { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: TRIUM_ORANGE } } },
      { text: { text: "Trium Limited · Confidential", options: { x: 0.5, y: 7.0, w: 6, h: 0.3, fontFace: FONT, fontSize: 9, color: MUTED } } },
    ],
    slideNumber: { x: 12.4, y: 7.0, fontFace: FONT, fontSize: 9, color: MUTED },
  });

  // Title slide
  const title = pptx.addSlide();
  title.background = { color: "FFFFFF" };
  title.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 0.35, h: 7.5, fill: { color: TRIUM_ORANGE } });
  title.addText(model.title, { x: 0.9, y: 2.6, w: 11.5, h: 1.2, fontFace: FONT, fontSize: 36, bold: true, color: INK });
  title.addText(model.subtitle, { x: 0.9, y: 3.8, w: 11.5, h: 0.5, fontFace: FONT, fontSize: 16, color: TRIUM_ORANGE });

  // One slide per section
  for (const s of model.sections) {
    const slide = pptx.addSlide({ masterName: "TRIUM" });
    slide.addText(s.title, { x: 0.5, y: 0.35, w: 12.3, h: 0.7, fontFace: FONT, fontSize: 26, bold: true, color: INK });
    slide.addShape(pptx.ShapeType.line, { x: 0.5, y: 1.05, w: 1.2, h: 0, line: { color: TRIUM_ORANGE, width: 3 } });
    const hasTable = s.rows.length > 0;
    slide.addText(s.body || " ", {
      x: 0.5, y: 1.3, w: hasTable ? 6.0 : 12.3, h: 5.4, fontFace: FONT, fontSize: 15, color: INK, valign: "top", paraSpaceAfter: 6,
    });
    if (hasTable) {
      slide.addTable(tableRows(["Initiative", "Item", "Value"], s.rows), {
        x: 6.8, y: 1.3, w: 6.0, fontFace: FONT, fontSize: 11, border: { type: "solid", pt: 0.5, color: "E8E6DF" }, autoPage: true,
      });
    }
    if (s.notes) slide.addNotes(s.notes);
  }

  // Metrics table
  const metrics = pptx.addSlide({ masterName: "TRIUM" });
  metrics.addText("Validated metrics", { x: 0.5, y: 0.35, w: 12.3, h: 0.7, fontFace: FONT, fontSize: 26, bold: true, color: INK });
  if (model.metricsTable.rows.length) {
    metrics.addTable(tableRows(model.metricsTable.header, model.metricsTable.rows), {
      x: 0.5, y: 1.3, w: 12.3, fontFace: FONT, fontSize: 12, border: { type: "solid", pt: 0.5, color: "E8E6DF" }, autoPage: true,
    });
  } else {
    metrics.addText("No validated figures for this period.", { x: 0.5, y: 1.3, w: 12.3, h: 0.5, fontFace: FONT, fontSize: 14, color: MUTED });
  }

  await pptx.writeFile({ fileName: model.fileName });
  return model.fileName;
}
