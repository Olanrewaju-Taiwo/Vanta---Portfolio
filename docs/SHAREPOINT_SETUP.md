# Connecting Vanta to SharePoint

Vanta talks to SharePoint through Microsoft Graph as an **app** (no user sign-in). An IT admin with Entra ID (Azure AD) rights does steps 1–3 once; then the five values go into Vanta's Convex environment.

What it enables, from each initiative's **Files** card:

- **Create SharePoint folder**: makes `Vanta/Initiatives/<initiative name>` (or your `SHAREPOINT_ROOT_PATH`) and links it.
- **Link existing folder**: point the initiative at a folder that already exists.
- **Bring in files**: pick SharePoint files and either **Link** them (they stay in SharePoint; Vanta keeps the record, extraction and search) or **Copy** them into Vanta.
- **Copy to SharePoint** / **Move**: send a Vanta file to the linked folder. Move deletes Vanta's copy only after SharePoint confirms the upload. An idea's original submission deck is always copied, never moved.
- **Create folders** anywhere in the library from the SharePoint browser.

Linked files open in Vanta's viewer and can be extracted and asked about, using short-lived download links that Graph issues per request.

## 1. Register the app

1. Entra admin centre → **Identity → Applications → App registrations → New registration**.
2. Name: `Vanta SharePoint`. Supported accounts: *this organisation only*. No redirect URI.
3. Copy the **Application (client) ID** and **Directory (tenant) ID**.

## 2. Give it access (pick one)

**Recommended: one site only (`Sites.Selected`)**

1. App registration → **API permissions → Add → Microsoft Graph → Application permissions → `Sites.Selected`** → *Grant admin consent*.
2. Grant the app write access to the one site (Graph Explorer, or PowerShell `Grant-PnPAzureADAppSitePermission`):

   ```http
   POST https://graph.microsoft.com/v1.0/sites/{site-id}/permissions
   { "roles": ["write"],
     "grantedToIdentities": [{ "application": { "id": "<client id>", "displayName": "Vanta SharePoint" } }] }
   ```

**Simpler, broader: every site (`Sites.ReadWrite.All`)**. Add the application permission `Sites.ReadWrite.All` and grant admin consent.

## 3. Create a client secret

App registration → **Certificates & secrets → New client secret** (e.g. 12 months). Copy the **Value** now; it is shown once. Put a renewal reminder in the calendar.

## 4. Configure Vanta (Convex environment)

```bash
npx convex env set MS_TENANT_ID        <tenant id>
npx convex env set MS_CLIENT_ID        <client id>
npx convex env set MS_CLIENT_SECRET    <secret value>
npx convex env set SHAREPOINT_HOSTNAME trium.sharepoint.com
npx convex env set SHAREPOINT_SITE_PATH sites/<SiteName>
# optional
npx convex env set SHAREPOINT_ROOT_PATH  "Vanta/Initiatives"
npx convex env set SHAREPOINT_DRIVE_ID   <library drive id>   # only if not the site's main "Documents" library
```

Set them on the dev deployment first, test, then on production. Until all five required values are set, the SharePoint panel stays hidden.

## Access in Vanta

- Browsing SharePoint from Vanta needs the **View documents** permission. Creating folders, linking, bringing in, copying and moving need **Manage documents**.
- A document's Vanta access tier (Internal / Restricted / Confidential) still applies: Vanta won't fetch a file for someone above their tier.
- The app identity can reach whatever step 2 allowed, so prefer `Sites.Selected` scoped to the Ventures site.
