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
import { Page, PageHead } from "../ui/Page.jsx";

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

const ORANGE = "#E86C00";

function ReportModelPanel({ canManage }) {
  const catalog = useQuery(api.reportAi.catalog) ?? [];
  const current = useQuery(api.reportAi.resolveModel);
  const setModel = useMutation(api.reportAi.setModel);
  const [busy, setBusy] = useState(false);

  const choose = async (id) => {
    if (!canManage || busy || id === current?.id) return;
    setBusy(true);
    try {
      const r = await setModel({ id });
      toastSuccess(`Reports will now be drafted by ${r.alias}`);
    } catch (err) { toastError("Could not switch model", friendlyError(err)); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ display: "grid", gap: 12, paddingTop: 12, maxWidth: 600 }}>
      <p style={{ margin: 0, fontSize: 13, color: "var(--textMuted)" }}>
        Choose who drafts your reports and newsletters. Switch whenever you like — it only changes new drafts, never ones you've already made.
      </p>
      <div style={{ display: "grid", gap: 10 }}>
        {catalog.map((m) => {
          const active = current?.id === m.id;
          return (
            <button
              key={m.id} type="button" onClick={() => choose(m.id)} disabled={!canManage || busy}
              style={{
                textAlign: "left", display: "flex", gap: 12, alignItems: "flex-start", padding: "12px 14px",
                borderRadius: 10, cursor: canManage ? "pointer" : "default", fontFamily: "inherit",
                border: `1px solid ${active ? ORANGE : "var(--cardBorder)"}`,
                background: active ? "rgba(232,108,0,0.08)" : "var(--card)",
                opacity: !canManage ? 0.85 : 1,
              }}
            >
              <Icon
                name={active ? "radio_button_checked" : "radio_button_unchecked"} size={20}
                style={{ color: active ? ORANGE : "var(--textMuted)", marginTop: 1, flexShrink: 0 }}
              />
              <div style={{ display: "grid", gap: 3 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: "var(--text)" }}>
                  {m.alias}
                  {active && <span style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: 0.4, color: ORANGE, marginLeft: 8 }}>IN USE</span>}
                </span>
                <span style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.45 }}>{m.tagline}</span>
              </div>
            </button>
          );
        })}
      </div>
      <p style={{ margin: 0, fontSize: 11.5, color: "var(--textMuted)" }}>
        Runs on your own NVIDIA key. Drafts are written only from the sources you pick in Files — nothing leaves the firm.
      </p>
    </div>
  );
}

export default function ReportingSettings({ canManage = false, canConfigure = false }) {
  const [params] = useSearchParams();
  const tab = params.get("tab");
  return (
    <Page>
      <PageHead icon="settings" title="Reporting settings"
        purpose="How the firm shows up on reports, the structure the AI follows, who signs off, and the calendar." />
      <div style={{ display: "grid", gap: 12 }} data-testid="reporting-settings">
      <Disclosure icon="business" label="Firm branding" hint="name · logo · colours — how the firm shows up on reports and links" defaultOpen={tab === "branding"}>
        <FirmBrandingPanel canManage={canManage || canConfigure} />
      </Disclosure>
      <Disclosure icon="style" label="Report templates" hint="MPR · Board structure the AI follows" defaultOpen={tab === "templates" || (!tab && tab !== "branding")}>
        <div style={{ paddingTop: 12 }}><HouseTemplatesPanel canManage={canManage} /></div>
      </Disclosure>
      <Disclosure icon="smart_toy" label="AI model" hint="which AI drafts your reports — pick it by name" defaultOpen={tab === "model"}>
        <ReportModelPanel canManage={canConfigure} />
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
    </Page>
  );
}
