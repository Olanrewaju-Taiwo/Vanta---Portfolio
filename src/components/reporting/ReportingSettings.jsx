/**
 * components/reporting/ReportingSettings.jsx — /reporting/settings.
 *
 * Everything that configures the cycle, each behind its own Disclosure:
 * firm branding (name, logo, colours), house templates (what the AI follows),
 * approver chains, calendar dates.
 * ?tab=branding|templates|approvers|calendar opens that section.
 */
import React, { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../../convex/_generated/api";
import { toastError, toastSuccess, friendlyError } from "../../toast.js";
import HouseTemplatesPanel from "../reports/HouseTemplatesPanel.jsx";
import { ChainSettings } from "../ApprovalsView.jsx";
import { CalendarSettings } from "../ReportingCalendarView.jsx";
import { Button, Disclosure, Icon, hubCard, eyebrow } from "./ui.jsx";

const field = {
  width: "100%", padding: "8px 10px", borderRadius: 6, border: "1px solid var(--cardBorder)",
  background: "var(--card)", color: "var(--text)", fontFamily: "inherit", fontSize: 13.5, boxSizing: "border-box",
};

function FirmBrandingPanel({ canManage }) {
  const brands = useQuery(api.lpReporting.listBrands) ?? [];
  const saveBrand = useMutation(api.lpReporting.saveBrand);
  const uploadUrl = useMutation(api.lpReporting.generateUploadUrl);
  const defaultBrand = brands.find((b) => b.isDefault) ?? brands[0];
  const [name, setName] = useState(defaultBrand?.name ?? "Trium Limited");
  const [accentColor, setAccent] = useState(defaultBrand?.accentColor ?? "#E86C00");
  const [headingFont, setHeadingFont] = useState(defaultBrand?.headingFont ?? "Lato");
  const [bodyFont, setBodyFont] = useState(defaultBrand?.bodyFont ?? "Lato");
  const [footerText, setFooterText] = useState(defaultBrand?.footerText ?? "");
  const [replyTo, setReplyTo] = useState(defaultBrand?.replyTo ?? "");
  const [logoId, setLogoId] = useState(defaultBrand?.logoId ?? null);
  const [logoUrl, setLogoUrl] = useState(defaultBrand?.logoUrl ?? null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const handleLogo = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const url = await uploadUrl();
      const res = await fetch(url, { method: "POST", headers: { "Content-Type": file.type }, body: file });
      const { storageId } = await res.json();
      setLogoId(storageId);
      setLogoUrl(URL.createObjectURL(file));
      toastSuccess("Logo uploaded");
    } catch (err) { toastError("Upload failed", friendlyError(err)); }
    finally { setBusy(false); }
  };

  const save = async () => {
    setBusy(true);
    try {
      await saveBrand({
        id: defaultBrand?._id ?? undefined,
        name, accentColor, headingFont, bodyFont, footerText: footerText || undefined,
        replyTo: replyTo || undefined, logoId: logoId ?? undefined, isDefault: true,
      });
      toastSuccess("Firm branding saved");
    } catch (err) { toastError("Could not save", friendlyError(err)); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ display: "grid", gap: 16, paddingTop: 12, maxWidth: 600 }}>
      <p style={{ margin: 0, fontSize: 13, color: "var(--textMuted)" }}>
        This is how the firm shows up on your agreements, reports and links.
      </p>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <div
          style={{
            width: 80, height: 80, borderRadius: 8, border: "1px solid var(--cardBorder)",
            background: "var(--card)", display: "flex", alignItems: "center", justifyContent: "center",
            overflow: "hidden", cursor: canManage ? "pointer" : "default",
          }}
          onClick={() => canManage && fileRef.current?.click()}
          title={canManage ? "Click to upload logo" : ""}
        >
          {logoUrl ? <img src={logoUrl} alt="Logo" style={{ maxWidth: "100%", maxHeight: "100%" }} />
            : <Icon name="business" size={32} style={{ color: "var(--textMuted)" }} />}
        </div>
        <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }}
          onChange={(e) => { if (e.target.files[0]) handleLogo(e.target.files[0]); e.target.value = ""; }} />
        <div style={{ display: "grid", gap: 6, flex: 1 }}>
          <span style={{ fontSize: 18, fontWeight: 700, color: "var(--text)" }}>{name || "Firm name"}</span>
          <span style={{ fontSize: 12, color: "var(--textMuted)" }}>
            <span style={{ display: "inline-block", width: 12, height: 12, borderRadius: 2, background: accentColor, verticalAlign: "middle", marginRight: 6 }} />
            {headingFont} · {accentColor}
          </span>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={eyebrow}>Firm name</span>
          <input style={field} value={name} onChange={(e) => setName(e.target.value)} disabled={!canManage} />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={eyebrow}>Accent colour</span>
          <div style={{ display: "flex", gap: 8 }}>
            <input type="color" value={accentColor} onChange={(e) => setAccent(e.target.value)} disabled={!canManage}
              style={{ width: 36, height: 34, padding: 0, border: "1px solid var(--cardBorder)", borderRadius: 4, cursor: "pointer" }} />
            <input style={{ ...field, flex: 1 }} value={accentColor} onChange={(e) => setAccent(e.target.value)} disabled={!canManage} />
          </div>
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={eyebrow}>Heading font</span>
          <input style={field} value={headingFont} onChange={(e) => setHeadingFont(e.target.value)} disabled={!canManage} />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          <span style={eyebrow}>Body font</span>
          <input style={field} value={bodyFont} onChange={(e) => setBodyFont(e.target.value)} disabled={!canManage} />
        </label>
        <label style={{ display: "grid", gap: 4, gridColumn: "1 / -1" }}>
          <span style={eyebrow}>Footer text</span>
          <input style={field} value={footerText} onChange={(e) => setFooterText(e.target.value)} disabled={!canManage}
            placeholder="e.g. Trium Limited · Confidential" />
        </label>
        <label style={{ display: "grid", gap: 4, gridColumn: "1 / -1" }}>
          <span style={eyebrow}>Reply-to email</span>
          <input style={field} type="email" value={replyTo} onChange={(e) => setReplyTo(e.target.value)} disabled={!canManage}
            placeholder="reports@trium.ng" />
        </label>
      </div>
      {canManage && (
        <div><Button kind="primary" icon="save" onClick={save} disabled={busy || !name.trim()}>{busy ? "Saving…" : "Save branding"}</Button></div>
      )}
    </div>
  );
}

export default function ReportingSettings({ canManage = false, canConfigure = false }) {
  const [params] = useSearchParams();
  const tab = params.get("tab");
  return (
    <div style={{ display: "grid", gap: 14, maxWidth: 1100 }} data-testid="reporting-settings">
      <Disclosure icon="business" label="Firm branding" hint="name · logo · colours — how the firm shows up on reports and links" defaultOpen={tab === "branding"}>
        <FirmBrandingPanel canManage={canManage || canConfigure} />
      </Disclosure>
      <Disclosure icon="style" label="Report templates" hint="MPR · Board structure the AI follows" defaultOpen={tab === "templates" || (!tab && tab !== "branding")}>
        <div style={{ paddingTop: 12 }}><HouseTemplatesPanel canManage={canManage} /></div>
      </Disclosure>
      {canConfigure && (
        <Disclosure icon="verified_user" label="Approvers" hint="who signs off each report type" defaultOpen={tab === "approvers"}>
          <div style={{ paddingTop: 12 }}><ChainSettings /></div>
        </Disclosure>
      )}
      {canConfigure && (
        <Disclosure icon="calendar_month" label="Calendar dates & reminders" hint="day of month per checkpoint" defaultOpen={tab === "calendar"}>
          <div style={{ paddingTop: 12 }}><CalendarSettings /></div>
        </Disclosure>
      )}
      <div style={{ ...hubCard, padding: "12px 16px", display: "flex", gap: 10, alignItems: "center", fontSize: 13, color: "var(--textMuted)" }}>
        <Icon name="mail_lock" />
        Reminder and scheduled emails are off unless AUTOMATED_EMAILS_ENABLED is set on the server. In-app reminders always show.
      </div>
    </div>
  );
}
