"use node";
/**
 * r2.ts — Cloudflare R2 object storage (S3-compatible).
 *
 * Files are migrating off Convex storage to R2 to reclaim space. This holds the
 * S3 client and a connectivity check; the upload/serve/backfill logic builds on
 * top of r2Client(). Credentials come from Convex env:
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
 */
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export function r2Client(): { client: S3Client; bucket: string } {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET;
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) {
    throw new Error("R2 is not configured. Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET.");
  }
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
  return { client, bucket };
}

/** Write a tiny object, read it back, delete it — proves the bucket is reachable
 *  and the credentials can read and write. Run with: npx convex run r2:ping */
export const ping = internalAction({
  args: {},
  handler: async (): Promise<{ ok: boolean; bucket: string; roundTrip: string }> => {
    const accountId = process.env.R2_ACCOUNT_ID ?? "";
    const host = `${accountId}.r2.cloudflarestorage.com`;
    const { client, bucket } = r2Client();
    const key = `__healthcheck/${Date.now()}.txt`;
    const body = `vanta r2 ok ${new Date().toISOString()}`;
    try {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: "text/plain" }));
      const got = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      const text = await got.Body!.transformToString();
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      return { ok: text === body, bucket, roundTrip: text };
    } catch (err) {
      const e = err as { name?: string; message?: string; cause?: { code?: string; message?: string; errno?: string } };
      throw new Error(
        `R2 request failed. endpointHostLength=${host.length} bucket=${bucket} ` +
        `name=${e.name} message=${e.message} ` +
        `cause.code=${e.cause?.code ?? "-"} cause.message=${e.cause?.message ?? "-"} cause.errno=${e.cause?.errno ?? "-"}`,
      );
    }
  },
});

/** A short-lived signed URL to read one object — used by the /r2file redirect. */
export const presignGet = internalAction({
  args: { key: v.string(), expiresIn: v.optional(v.number()) },
  handler: async (_ctx, args): Promise<string> => {
    const { client, bucket } = r2Client();
    return await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: args.key }), {
      expiresIn: args.expiresIn ?? 600,
    });
  },
});

export const deleteObject = internalAction({
  args: { key: v.string() },
  handler: async (_ctx, args): Promise<void> => {
    const { client, bucket } = r2Client();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: args.key }));
  },
});

function r2KeyFor(id: string, name: string): string {
  const safe = (name || "file").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^_+/, "").slice(-80) || "file";
  return `files/${id}/${safe}`;
}

/**
 * Move one file from Convex storage to R2, then reclaim the Convex copy.
 * If R2 is unreachable the Convex copy is kept so the file still works. Either
 * way the file's text gets extracted afterwards.
 */
export const migrateItem = internalAction({
  args: { itemId: v.id("fileItems") },
  handler: async (ctx, args): Promise<void> => {
    const item = await ctx.runQuery(internal.fileRepo.getItemForMigrate, { id: args.itemId });
    if (!item) {
      await ctx.scheduler.runAfter(0, internal.fileText.extract, { itemId: args.itemId });
      return;
    }
    try {
      if (!item.url) throw new Error("no source url");
      const res = await fetch(item.url);
      if (!res.ok) throw new Error(`convex fetch ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const { client, bucket } = r2Client();
      const key = r2KeyFor(args.itemId, item.name);
      await client.send(new PutObjectCommand({
        Bucket: bucket, Key: key, Body: buf,
        ContentType: item.fileType ?? "application/octet-stream",
      }));
      await ctx.runMutation(internal.fileRepo.setItemR2Key, { id: args.itemId, r2Key: key });
      await ctx.scheduler.runAfter(0, internal.fileText.extract, { itemId: args.itemId });
      await ctx.runMutation(internal.fileRepo.clearConvexBlob, { id: args.itemId });
    } catch {
      // R2 unavailable — keep the Convex copy and still read the text from it.
      await ctx.scheduler.runAfter(0, internal.fileText.extract, { itemId: args.itemId });
    }
  },
});

/** Backfill: move every file still sitting in Convex storage to R2. */
export const migrateAll = internalAction({
  args: {},
  handler: async (ctx): Promise<{ scheduled: number }> => {
    const ids = await ctx.runQuery(internal.fileRepo.itemsToMigrate, {});
    for (const id of ids) await ctx.scheduler.runAfter(0, internal.r2.migrateItem, { itemId: id });
    return { scheduled: ids.length };
  },
});
