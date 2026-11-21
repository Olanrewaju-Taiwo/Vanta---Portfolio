import { describe, expect, it } from "vitest";
import {
  chunkRanges, encodePath, graphClient, readConfig, toDriveItem, validateItemName,
  SIMPLE_UPLOAD_LIMIT, UPLOAD_CHUNK,
} from "../convex/sharepointGraph.ts";
import { mergeInitiativeFiles } from "../convex/initiativeFilesLib.ts";

const env = {
  MS_TENANT_ID: "tenant-1", MS_CLIENT_ID: "client-1", MS_CLIENT_SECRET: "secret",
  SHAREPOINT_HOSTNAME: "https://trium.sharepoint.com/", SHAREPOINT_SITE_PATH: "/sites/Ventures/",
};

/** A fake Microsoft Graph: routes by method + URL prefix, records calls. */
function fakeGraph(routes) {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    const method = init.method || "GET";
    calls.push({ method, url: String(url), init });
    const route = routes.find(([m, prefix]) => m === method && String(url).startsWith(prefix));
    if (!route) return new Response(JSON.stringify({ error: { code: "itemNotFound", message: "nope" } }), { status: 404 });
    const [, , status, body] = route;
    return new Response(typeof body === "function" ? JSON.stringify(body(init, String(url))) : JSON.stringify(body), { status });
  };
  return { fetchImpl, calls };
}

const TOKEN = ["POST", "https://login.microsoftonline.com/tenant-1/", 200, { access_token: "tok", expires_in: 3600 }];
const SITE = ["GET", "https://graph.microsoft.com/v1.0/sites/trium.sharepoint.com:/sites/Ventures", 200, { id: "site-1", displayName: "Ventures", webUrl: "https://trium.sharepoint.com/sites/Ventures" }];
const DRIVE = ["GET", "https://graph.microsoft.com/v1.0/sites/site-1/drive", 200, { id: "drive-1" }];

describe("readConfig", () => {
  it("normalises host and path, and lists what is missing", () => {
    const { config } = readConfig(env);
    expect(config).toMatchObject({ hostname: "trium.sharepoint.com", sitePath: "sites/Ventures" });
    expect(readConfig({ MS_TENANT_ID: "x" }).missing).toEqual(["MS_CLIENT_ID", "MS_CLIENT_SECRET", "SHAREPOINT_HOSTNAME", "SHAREPOINT_SITE_PATH"]);
  });
});

describe("validateItemName", () => {
  it("accepts normal names and rejects SharePoint-invalid ones", () => {
    expect(validateItemName("  Fiducia Q3 board pack ")).toBe("Fiducia Q3 board pack");
    for (const bad of ["", "a/b", "what?", "x:y", "ends.", "con", "~$lock.docx", 'say "hi"']) {
      expect(() => validateItemName(bad)).toThrow();
    }
  });
});

describe("helpers", () => {
  it("encodes paths per segment and splits uploads into 320 KiB-multiple chunks", () => {
    expect(encodePath("/Vanta/Initiatives/Fiducia & Co/")).toBe("Vanta/Initiatives/Fiducia%20%26%20Co");
    expect(UPLOAD_CHUNK % (320 * 1024)).toBe(0);
    const ranges = chunkRanges(UPLOAD_CHUNK * 2 + 10);
    expect(ranges).toHaveLength(3);
    expect(ranges[2]).toEqual({ start: UPLOAD_CHUNK * 2, end: UPLOAD_CHUNK * 2 + 9 });
  });

  it("maps Graph items", () => {
    expect(toDriveItem({ id: "1", name: "Deck.pdf", size: 10, file: { mimeType: "application/pdf" }, parentReference: { id: "p", path: "/drives/d/root:/Vanta" } }))
      .toEqual({ id: "1", name: "Deck.pdf", isFolder: false, size: 10, mimeType: "application/pdf", parentId: "p", path: "/Vanta" });
    expect(toDriveItem({ id: "2", name: "Folder", folder: { childCount: 3 } })).toMatchObject({ isFolder: true, childCount: 3 });
  });
});

describe("graphClient", () => {
  it("signs in once, resolves the library and lists folders first", async () => {
    const { fetchImpl, calls } = fakeGraph([
      TOKEN, SITE, DRIVE,
      ["GET", "https://graph.microsoft.com/v1.0/drives/drive-1/root/children", 200, {
        value: [{ id: "f", name: "b.pdf", file: {} }, { id: "d", name: "Zeta", folder: { childCount: 0 } }],
      }],
    ]);
    const graph = graphClient(readConfig(env).config, fetchImpl);
    const items = await graph.listChildren();
    expect(items.map((i) => i.name)).toEqual(["Zeta", "b.pdf"]);
    await graph.listChildren();
    expect(calls.filter((c) => c.url.includes("oauth2")).length).toBe(1);
    expect(calls.find((c) => c.url.includes("/children")).init.headers.Authorization).toBe("Bearer tok");
  });

  it("creates folders with conflict=fail and explains name clashes", async () => {
    const { fetchImpl, calls } = fakeGraph([
      TOKEN, SITE, DRIVE,
      ["POST", "https://graph.microsoft.com/v1.0/drives/drive-1/items/parent-1/children", 201, { id: "new", name: "Q3", folder: {} }],
      ["POST", "https://graph.microsoft.com/v1.0/drives/drive-1/root/children", 409, { error: { code: "nameAlreadyExists", message: "exists" } }],
    ]);
    const graph = graphClient(readConfig(env).config, fetchImpl);
    expect((await graph.createFolder("parent-1", "Q3")).id).toBe("new");
    const body = JSON.parse(calls.find((c) => c.url.endsWith("parent-1/children")).init.body);
    expect(body).toEqual({ name: "Q3", folder: {}, "@microsoft.graph.conflictBehavior": "fail" });
    await expect(graph.createFolder(undefined, "Q3")).rejects.toThrow("already exists");
  });

  it("uploads small files with one PUT and large ones through an upload session", async () => {
    const { fetchImpl, calls } = fakeGraph([
      TOKEN, SITE, DRIVE,
      ["PUT", "https://graph.microsoft.com/v1.0/drives/drive-1/items/folder-1:/small.pdf:/content", 201, { id: "s1", name: "small.pdf", size: 5, file: {} }],
      ["POST", "https://graph.microsoft.com/v1.0/drives/drive-1/items/folder-1:/big.pdf:/createUploadSession", 200, { uploadUrl: "https://upload.example/session" }],
      ["PUT", "https://upload.example/session", 202, (init) => (init.headers["Content-Range"].endsWith(`/${SIMPLE_UPLOAD_LIMIT + UPLOAD_CHUNK}`) && init.headers["Content-Range"].startsWith(`bytes ${UPLOAD_CHUNK}-`)
        ? { id: "b1", name: "big.pdf", size: SIMPLE_UPLOAD_LIMIT + UPLOAD_CHUNK, file: {} } : { nextExpectedRanges: ["x"] })],
    ]);
    const graph = graphClient({ ...readConfig(env).config, driveId: "drive-1" }, fetchImpl);
    expect((await graph.upload("folder-1", "small.pdf", new ArrayBuffer(5), "application/pdf")).id).toBe("s1");
    const big = await graph.upload("folder-1", "big.pdf", new ArrayBuffer(SIMPLE_UPLOAD_LIMIT + UPLOAD_CHUNK));
    expect(big.id).toBe("b1");
    const chunkCalls = calls.filter((c) => c.url === "https://upload.example/session");
    expect(chunkCalls).toHaveLength(2);
    expect(chunkCalls[0].init.headers.Authorization).toBeUndefined(); // session URLs are pre-authenticated
  });

  it("reports sign-in failures plainly", async () => {
    const { fetchImpl } = fakeGraph([["POST", "https://login.microsoftonline.com/", 401, { error: "invalid_client", error_description: "AADSTS7000215: Invalid client secret.\r\nTrace" }]]);
    const graph = graphClient(readConfig(env).config, fetchImpl);
    await expect(graph.listChildren()).rejects.toThrow("SharePoint sign-in failed: AADSTS7000215: Invalid client secret.");
  });
});

describe("SharePoint-only files in an initiative", () => {
  it("show as files with no stored URL, keyed by their SharePoint item", () => {
    const rows = mergeInitiativeFiles({ name: "Fiducia" }, [{
      _id: "d1", _creationTime: 1, name: "Board deck.pdf", storage: "sharepoint", spItemId: "sp-9",
      spWebUrl: "https://trium.sharepoint.com/x", source: "SharePoint",
    }], []);
    expect(rows[0]).toMatchObject({ key: "sp:sp-9", kind: "file", url: null, storage: "sharepoint", spWebUrl: "https://trium.sharepoint.com/x", documentId: "d1" });
  });
});
