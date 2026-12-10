"use node";
/**
 * fileText.ts — read the text out of an uploaded file so reports can draft from
 * its real contents instead of just its name. Runs in Convex's Node runtime
 * (needs npm parsers), scheduled by fileRepo.addFile and runnable as a backfill.
 *
 * Supported: PDF (unpdf), Word .docx (mammoth), and plain-text formats. Anything
 * else (images, spreadsheets, slide decks) stores no text, and sourceText then
 * tells the model not to invent that file's contents.
 */
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { r2Client } from "./r2";

const MAX_CHARS = 200_000;

const isPdf  = (name: string, type?: string) => (!!type && type.includes("pdf")) || /\.pdf$/i.test(name);
const isDocx = (name: string, type?: string) =>
  (!!type && (type.includes("wordprocessingml") || type.includes("msword"))) || /\.docx$/i.test(name);
const isText = (name: string, type?: string) =>
  (!!type && type.startsWith("text/")) || /\.(txt|md|markdown|csv|tsv|json|log|html?|xml|ya?ml)$/i.test(name);

async function readText(buf: ArrayBuffer, name: string, type?: string): Promise<string> {
  if (isPdf(name, type)) {
    const { getDocumentProxy, extractText: extractPdfText } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractPdfText(pdf, { mergePages: true });
    return typeof text === "string" ? text : Array.isArray(text) ? text.join("\n") : "";
  }
  if (isDocx(name, type)) {
    const mammoth = await import("mammoth");
    const { value } = await (mammoth.default ?? mammoth).extractRawText({ buffer: Buffer.from(buf) });
    return value ?? "";
  }
  if (isText(name, type)) {
    return new TextDecoder().decode(buf);
  }
  return "";
}

/** Read one file item and store its text. Safe to run more than once. */
export const extract = internalAction({
  args: { itemId: v.id("fileItems") },
  handler: async (ctx, args): Promise<void> => {
    const item = await ctx.runQuery(internal.fileRepo.getItemForExtract, { id: args.itemId });
    if (!item || (!item.r2Key && !item.url)) return;
    let text = "";
    try {
      let buf: ArrayBuffer;
      if (item.r2Key) {
        const { client, bucket } = r2Client();
        const got = await client.send(new GetObjectCommand({ Bucket: bucket, Key: item.r2Key }));
        const bytes = await got.Body!.transformToByteArray();
        buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      } else {
        const res = await fetch(item.url!);
        buf = await res.arrayBuffer();
      }
      text = await readText(buf, item.name, item.fileType ?? undefined);
    } catch {
      text = "";
    }
    text = text.replace(/\u0000/g, "").replace(/[ \t]+\n/g, "\n").trim().slice(0, MAX_CHARS);
    await ctx.runMutation(internal.fileRepo.setItemBody, { id: args.itemId, body: text });
  },
});

/** Backfill: extract text for every uploaded file that has none yet. */
export const extractMissing = internalAction({
  args: {},
  handler: async (ctx): Promise<{ scheduled: number }> => {
    const ids = await ctx.runQuery(internal.fileRepo.fileItemsMissingText, {});
    for (const id of ids) await ctx.scheduler.runAfter(0, internal.fileText.extract, { itemId: id });
    return { scheduled: ids.length };
  },
});
