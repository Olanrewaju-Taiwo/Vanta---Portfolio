/**
 * sharepointGraph.ts — a small Microsoft Graph client for Vanta's SharePoint
 * connection (app-only, client-credentials flow).
 *
 * Configuration (Convex environment variables; see docs/SHAREPOINT_SETUP.md):
 *   MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET   Entra ID app registration
 *   SHAREPOINT_HOSTNAME   e.g. trium.sharepoint.com
 *   SHAREPOINT_SITE_PATH  e.g. sites/Ventures   (the site holding the library)
 *   SHAREPOINT_DRIVE_ID   optional; defaults to the site's main library
 *   SHAREPOINT_ROOT_PATH  optional folder for initiative folders, e.g. Vanta/Initiatives
 *
 * Every call takes `fetchImpl` so the logic is unit-tested without a tenant.
 * No Convex server imports here.
 */

export const GRAPH = "https://graph.microsoft.com/v1.0";
export const SIMPLE_UPLOAD_LIMIT = 4 * 1024 * 1024;        // Graph: PUT …/content up to 4 MB
export const UPLOAD_CHUNK = 320 * 1024 * 20;                // 6.25 MB, a multiple of 320 KiB

export type SharePointConfig = {
  tenantId: string;
  clientId: string;
  clientSecret: string;
  hostname: string;
  sitePath: string;
  driveId?: string;
  rootPath?: string;
};

export type DriveItem = {
  id: string;
  name: string;
  isFolder: boolean;
  size?: number;
  mimeType?: string;
  webUrl?: string;
  lastModified?: string;
  childCount?: number;
  parentId?: string;
  path?: string;
};

type Env = Record<string, string | undefined>;
type FetchLike = typeof fetch;

/** Reads the configuration, or returns the list of missing variables. */
export function readConfig(env: Env): { config: SharePointConfig | null; missing: string[] } {
  const required = ["MS_TENANT_ID", "MS_CLIENT_ID", "MS_CLIENT_SECRET", "SHAREPOINT_HOSTNAME", "SHAREPOINT_SITE_PATH"];
  const missing = required.filter((k) => !env[k]?.trim());
  if (missing.length) return { config: null, missing };
  return {
    missing: [],
    config: {
      tenantId: env.MS_TENANT_ID!.trim(),
      clientId: env.MS_CLIENT_ID!.trim(),
      clientSecret: env.MS_CLIENT_SECRET!.trim(),
      hostname: env.SHAREPOINT_HOSTNAME!.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""),
      sitePath: env.SHAREPOINT_SITE_PATH!.trim().replace(/^\/+|\/+$/g, ""),
      ...(env.SHAREPOINT_DRIVE_ID?.trim() ? { driveId: env.SHAREPOINT_DRIVE_ID.trim() } : {}),
      ...(env.SHAREPOINT_ROOT_PATH?.trim() ? { rootPath: env.SHAREPOINT_ROOT_PATH.trim().replace(/^\/+|\/+$/g, "") } : {}),
    },
  };
}

/**
 * SharePoint folder/file names may not contain " * : < > ? / \ |, may not
 * start or end with spaces or end with a dot, and some names are reserved.
 */
export function validateItemName(raw: string): string {
  const name = String(raw ?? "").trim();
  if (!name) throw new Error("Enter a name.");
  if (name.length > 250) throw new Error("Names must be 250 characters or fewer.");
  if (/["*:<>?/\\|]/.test(name)) throw new Error('Names can\'t contain " * : < > ? / \\ |');
  if (name.endsWith(".")) throw new Error("Names can't end with a full stop.");
  if (/^(con|prn|aux|nul|com\d|lpt\d|_vti_|desktop\.ini)$/i.test(name) || name.startsWith("~$")) {
    throw new Error("That name is reserved in SharePoint.");
  }
  return name;
}

/** Encodes a folder path for /root:/{path}: addressing, segment by segment. */
export function encodePath(path: string) {
  return path.split("/").filter(Boolean).map(encodeURIComponent).join("/");
}

/** Byte ranges for a resumable upload session. */
export function chunkRanges(size: number, chunk = UPLOAD_CHUNK): { start: number; end: number }[] {
  const out = [];
  for (let start = 0; start < size; start += chunk) out.push({ start, end: Math.min(start + chunk, size) - 1 });
  return out;
}

export function toDriveItem(raw: any): DriveItem {
  return {
    id: raw.id,
    name: raw.name,
    isFolder: Boolean(raw.folder),
    ...(typeof raw.size === "number" ? { size: raw.size } : {}),
    ...(raw.file?.mimeType ? { mimeType: raw.file.mimeType } : {}),
    ...(raw.webUrl ? { webUrl: raw.webUrl } : {}),
    ...(raw.lastModifiedDateTime ? { lastModified: raw.lastModifiedDateTime } : {}),
    ...(raw.folder ? { childCount: raw.folder.childCount ?? 0 } : {}),
    ...(raw.parentReference?.id ? { parentId: raw.parentReference.id } : {}),
    ...(raw.parentReference?.path ? { path: String(raw.parentReference.path).replace(/^\/drives\/[^/]+\/root:?/, "") || "/" } : {}),
  };
}

/** A Graph client bound to one configuration and fetch implementation. */
export function graphClient(config: SharePointConfig, fetchImpl: FetchLike = fetch) {
  let token: { value: string; expires: number } | null = null;
  let driveId = config.driveId ?? null;

  async function accessToken() {
    if (token && token.expires > Date.now() + 60_000) return token.value;
    const res = await fetchImpl(`https://login.microsoftonline.com/${encodeURIComponent(config.tenantId)}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        scope: "https://graph.microsoft.com/.default",
        grant_type: "client_credentials",
      }).toString(),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok || !body.access_token) {
      throw new Error(`SharePoint sign-in failed: ${body.error_description?.split("\r\n")[0] || body.error || res.status}`);
    }
    token = { value: body.access_token, expires: Date.now() + (Number(body.expires_in) || 3600) * 1000 };
    return token.value;
  }

  async function call(path: string, init: RequestInit = {}, raw = false): Promise<any> {
    const url = path.startsWith("https://") ? path : `${GRAPH}${path}`;
    const res = await fetchImpl(url, {
      ...init,
      headers: { Authorization: `Bearer ${await accessToken()}`, ...(init.headers || {}) },
    });
    if (raw) return res;
    const body: any = res.status === 204 ? {} : await res.json().catch(() => ({}));
    if (!res.ok) {
      const code = body?.error?.code || res.status;
      const message = body?.error?.message || res.statusText;
      throw new Error(code === "nameAlreadyExists"
        ? "A file or folder with that name already exists there."
        : code === "itemNotFound" ? "That SharePoint item no longer exists."
        : code === "accessDenied" || res.status === 403 ? "Vanta's SharePoint app isn't allowed to do that on this site."
        : `SharePoint error (${code}): ${message}`);
    }
    return body;
  }

  async function drive() {
    if (driveId) return driveId;
    const site = await call(`/sites/${config.hostname}:/${encodePath(config.sitePath)}?$select=id,displayName`);
    const d = await call(`/sites/${site.id}/drive?$select=id`);
    driveId = d.id as string;
    return driveId;
  }

  const SELECT = "$select=id,name,folder,file,size,webUrl,lastModifiedDateTime,parentReference";

  return {
    accessToken,
    drive,

    async siteInfo() {
      const site = await call(`/sites/${config.hostname}:/${encodePath(config.sitePath)}?$select=id,displayName,webUrl`);
      return { name: site.displayName as string, webUrl: site.webUrl as string, driveId: await drive() };
    },

    async getItem(itemId: string): Promise<DriveItem> {
      return toDriveItem(await call(`/drives/${await drive()}/items/${encodeURIComponent(itemId)}?${SELECT}`));
    },

    async listChildren(itemId?: string): Promise<DriveItem[]> {
      const d = await drive();
      const base = itemId ? `/drives/${d}/items/${encodeURIComponent(itemId)}/children` : `/drives/${d}/root/children`;
      const out: DriveItem[] = [];
      let next: string | null = `${base}?${SELECT}&$top=200&$orderby=name`;
      while (next && out.length < 2000) {
        const page: any = await call(next);
        out.push(...(page.value || []).map(toDriveItem));
        next = page["@odata.nextLink"] || null;
      }
      return out.sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name));
    },

    /** Resolve a folder by path from the library root, creating missing levels. */
    async ensureFolderPath(path: string): Promise<DriveItem> {
      const d = await drive();
      let parent: DriveItem | null = null;
      for (const segment of path.split("/").filter(Boolean)) {
        const name = validateItemName(segment);
        const lookup = parent
          ? `/drives/${d}/items/${parent.id}:/${encodeURIComponent(name)}?${SELECT}`
          : `/drives/${d}/root:/${encodeURIComponent(name)}?${SELECT}`;
        const res: Response = await call(lookup, {}, true);
        if (res.ok) {
          parent = toDriveItem(await res.json());
        } else if (res.status === 404) {
          parent = await this.createFolder(parent?.id, name);
        } else {
          throw new Error(`SharePoint error (${res.status}) opening “${name}”.`);
        }
      }
      if (!parent) throw new Error("Empty folder path.");
      return parent;
    },

    async createFolder(parentId: string | undefined, rawName: string): Promise<DriveItem> {
      const name = validateItemName(rawName);
      const d = await drive();
      const path = parentId ? `/drives/${d}/items/${encodeURIComponent(parentId)}/children` : `/drives/${d}/root/children`;
      return toDriveItem(await call(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }),
      }));
    },

    /** A short-lived, pre-authenticated download URL for a file. */
    async downloadUrl(itemId: string): Promise<string> {
      const item = await call(`/drives/${await drive()}/items/${encodeURIComponent(itemId)}?$select=id,@microsoft.graph.downloadUrl`);
      const url = item["@microsoft.graph.downloadUrl"];
      if (!url) throw new Error("That SharePoint item has no downloadable content.");
      return url as string;
    },

    /** Upload bytes into a folder; picks a simple PUT or an upload session by size. */
    async upload(parentId: string, rawName: string, bytes: ArrayBuffer, mimeType?: string): Promise<DriveItem> {
      const name = validateItemName(rawName);
      const d = await drive();
      const target = `/drives/${d}/items/${encodeURIComponent(parentId)}:/${encodeURIComponent(name)}:`;
      if (bytes.byteLength <= SIMPLE_UPLOAD_LIMIT) {
        return toDriveItem(await call(`${target}/content?@microsoft.graph.conflictBehavior=rename`, {
          method: "PUT",
          headers: { "Content-Type": mimeType || "application/octet-stream" },
          body: bytes,
        }));
      }
      const session = await call(`${target}/createUploadSession`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "rename" } }),
      });
      let last: any = null;
      for (const { start, end } of chunkRanges(bytes.byteLength)) {
        // Upload-session URLs are pre-authenticated: no bearer token.
        const res = await fetchImpl(session.uploadUrl, {
          method: "PUT",
          headers: { "Content-Length": String(end - start + 1), "Content-Range": `bytes ${start}-${end}/${bytes.byteLength}` },
          body: bytes.slice(start, end + 1),
        });
        if (!res.ok) throw new Error(`SharePoint upload failed at byte ${start} (${res.status}).`);
        last = await res.json().catch(() => null);
      }
      if (!last?.id) throw new Error("SharePoint did not confirm the upload.");
      return toDriveItem(last);
    },
  };
}
