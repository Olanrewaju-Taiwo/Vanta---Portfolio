import React, { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { btn, card, IS, lbl } from "../styles.js";

export default function ProfileView({ profile }) {
  const [form, setForm] = useState({
    firstName: "", title: "", department: "", bio: "", phone: "", location: "",
  });
  const [avatarId, setAvatarId] = useState(undefined);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const saveProfile = useMutation(api.userProfiles.save);
  const generateUploadUrl = useMutation(api.userProfiles.generateAvatarUploadUrl);

  useEffect(() => {
    if (!profile) return;
    setForm({
      firstName: profile.firstName || "",
      title: profile.title || "",
      department: profile.department || "",
      bio: profile.bio || "",
      phone: profile.phone || "",
      location: profile.location || "",
    });
    setAvatarId(profile.avatarId);
    setAvatarPreview(profile.avatarUrl || "");
  }, [profile]);

  const setField = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setMessage("");
  };

  const uploadAvatar = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setError("Choose a PNG, JPEG, WebP or GIF image for your profile picture.");
      event.target.value = "";
      return;
    }
    if (file.size > 5_000_000) {
      setError("The profile picture must be 5 MB or smaller.");
      event.target.value = "";
      return;
    }
    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl();
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("The profile picture could not be uploaded.");
      const { storageId } = await response.json();
      setAvatarId(storageId);
      setAvatarPreview(URL.createObjectURL(file));
      setMessage("Profile picture uploaded. Save your profile to apply it.");
    } catch (uploadError) {
      setError(uploadError?.message || "The profile picture could not be uploaded.");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await saveProfile({ ...form, avatarId });
      setMessage("Your profile has been saved.");
    } catch (saveError) {
      setError(saveError?.message || "Your profile could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  if (!profile) return <div style={{ ...card, padding: 24 }}>Loading your profile…</div>;

  const completion = Math.round([
    form.firstName, form.title, form.department, form.bio, avatarId,
  ].filter((value) => Boolean(value && String(value).trim())).length / 5 * 100);
  const initials = (profile.displayName || profile.email || "U")
    .split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", display: "grid", gap: 18 }}>
      <section style={{ ...card, padding: 24 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <div style={{
            width: 76, height: 76, borderRadius: "50%", overflow: "hidden", flexShrink: 0,
            display: "grid", placeItems: "center", background: "var(--accentBg)",
            color: "var(--accent)", fontSize: 24, fontWeight: 900,
          }}>
            {avatarPreview
              ? <img src={avatarPreview} alt={`${profile.displayName} profile`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              : initials}
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontSize: 22, fontWeight: 900 }}>{profile.displayName}</div>
            <div style={{ color: "var(--textMuted)", fontSize: 13, marginTop: 4 }}>
              {[profile.title, profile.department].filter(Boolean).join(" · ") || profile.email}
            </div>
            <div style={{ height: 7, borderRadius: 8, background: "var(--inputBg)", overflow: "hidden", marginTop: 14 }}>
              <div style={{ height: "100%", width: `${completion}%`, background: "var(--accent)", transition: "width 0.2s" }} />
            </div>
            <div style={{ fontSize: 11, color: "var(--textMuted)", marginTop: 5 }}>Profile completion: {completion}%</div>
          </div>
        </div>
      </section>

      <form onSubmit={submit} style={{ ...card, padding: 24, display: "grid", gap: 16 }}>
        <div>
          <div style={{ fontSize: 17, fontWeight: 850 }}>Profile details</div>
          <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 4 }}>
            Your onboarding surname is locked. You may update your first name and professional details.
          </div>
        </div>

        <div style={{ padding: 14, borderRadius: 10, background: "var(--inputBg)" }}>
          <div style={{ ...lbl, marginBottom: 8 }}>Onboarding information · read only</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
            <div><div style={lbl}>Original name</div><div style={{ fontSize: 13 }}>{profile.onboardingName}</div></div>
            <div><div style={lbl}>Account email</div><div style={{ fontSize: 13, overflowWrap: "anywhere" }}>{profile.email}</div></div>
            {profile.role && <div><div style={lbl}>Access level</div><div style={{ fontSize: 13 }}>{profile.role}</div></div>}
          </div>
        </div>

        <label style={{ display: "grid", gap: 6 }}>
          <span style={lbl}>First name</span>
          <input required maxLength={80} value={form.firstName} onChange={setField("firstName")} style={IS} />
          <span style={{ fontSize: 11, color: "var(--textMuted)" }}>Your original surname remains unchanged.</span>
        </label>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
          <label style={{ display: "grid", gap: 6 }}>
            <span style={lbl}>Title / designation</span>
            <input maxLength={120} value={form.title} onChange={setField("title")} placeholder="e.g. Venture Analyst" style={IS} />
          </label>
          <label style={{ display: "grid", gap: 6 }}>
            <span style={lbl}>Department</span>
            <input maxLength={120} value={form.department} onChange={setField("department")} placeholder="e.g. Venture Building" style={IS} />
          </label>
          <label style={{ display: "grid", gap: 6 }}>
            <span style={lbl}>Phone</span>
            <input maxLength={40} value={form.phone} onChange={setField("phone")} style={IS} />
          </label>
          <label style={{ display: "grid", gap: 6 }}>
            <span style={lbl}>Location</span>
            <input maxLength={120} value={form.location} onChange={setField("location")} style={IS} />
          </label>
        </div>

        <label style={{ display: "grid", gap: 6 }}>
          <span style={lbl}>About me</span>
          <textarea maxLength={1000} rows={4} value={form.bio} onChange={setField("bio")} placeholder="A short professional introduction" style={{ ...IS, resize: "vertical" }} />
        </label>

        <label style={{ display: "grid", gap: 7 }}>
          <span style={lbl}>Profile picture</span>
          <input type="file" accept="image/*" onChange={uploadAvatar} disabled={uploading} />
          <span style={{ fontSize: 11, color: "var(--textMuted)" }}>Image files up to 5 MB.</span>
        </label>

        {error && <div role="alert" style={{ fontSize: 12, color: "var(--danger)" }}>{error}</div>}
        {message && <div role="status" style={{ fontSize: 12, color: "var(--success)" }}>{message}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button type="submit" disabled={saving || uploading} style={{ ...btn(true), padding: "10px 18px", opacity: saving || uploading ? 0.65 : 1 }}>
            {saving ? "Saving…" : uploading ? "Uploading picture…" : "Save profile"}
          </button>
        </div>
      </form>
    </div>
  );
}
