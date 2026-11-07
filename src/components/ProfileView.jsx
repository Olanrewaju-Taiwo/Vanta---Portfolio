import React, { useEffect, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { btn, card, IS, lbl } from "../styles.js";

export default function ProfileView({ profile }) {
  const cropSize = 256;
  const cropDrag = useRef(null);
  const avatarFileInput = useRef(null);
  const [form, setForm] = useState({
    firstName: "", title: "", department: "", bio: "", phone: "", location: "",
  });
  const [avatarId, setAvatarId] = useState(undefined);
  const [avatarPreview, setAvatarPreview] = useState("");
  const [cropImage, setCropImage] = useState(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropPan, setCropPan] = useState({ x: 0, y: 0 });
  const [clearAvatar, setClearAvatar] = useState(false);
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false);
  const [viewPhotoOpen, setViewPhotoOpen] = useState(false);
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
    setClearAvatar(false);
  }, [profile]);

  useEffect(() => () => {
    if (cropImage?.src) URL.revokeObjectURL(cropImage.src);
  }, [cropImage?.src]);

  useEffect(() => () => {
    if (avatarPreview.startsWith("blob:")) URL.revokeObjectURL(avatarPreview);
  }, [avatarPreview]);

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
    const src = URL.createObjectURL(file);
    setCropImage({ src, name: file.name, width: 0, height: 0 });
    setCropZoom(1);
    setCropPan({ x: 0, y: 0 });
    setMessage("");
    event.target.value = "";
  };

  const cropScale = cropImage?.width && cropImage?.height
    ? cropSize / Math.min(cropImage.width, cropImage.height) * cropZoom
    : 1;
  const cropImageLeft = cropImage?.width ? (cropSize - cropImage.width * cropScale) / 2 + cropPan.x : 0;
  const cropImageTop = cropImage?.height ? (cropSize - cropImage.height * cropScale) / 2 + cropPan.y : 0;
  const clampPan = (x, y, zoom = cropZoom) => {
    if (!cropImage?.width || !cropImage?.height) return { x, y };
    const scale = cropSize / Math.min(cropImage.width, cropImage.height) * zoom;
    return {
      x: Math.max(-(cropImage.width * scale - cropSize) / 2, Math.min((cropImage.width * scale - cropSize) / 2, x)),
      y: Math.max(-(cropImage.height * scale - cropSize) / 2, Math.min((cropImage.height * scale - cropSize) / 2, y)),
    };
  };

  const uploadCroppedAvatar = async () => {
    if (!cropImage?.width || !cropImage?.height) return;
    setError("");
    setUploading(true);
    try {
      const sourceSize = cropSize / cropScale;
      const sourceX = (cropSize / 2 - cropPan.x - (cropSize - cropImage.width * cropScale) / 2) / cropScale - sourceSize / 2;
      const sourceY = (cropSize / 2 - cropPan.y - (cropSize - cropImage.height * cropScale) / 2) / cropScale - sourceSize / 2;
      const image = new Image();
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error("The selected picture could not be read."));
        image.src = cropImage.src;
      });
      const canvas = document.createElement("canvas");
      canvas.width = 512;
      canvas.height = 512;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Your browser could not prepare the profile picture.");
      context.drawImage(
        image, sourceX, sourceY, sourceSize, sourceSize,
        0, 0, canvas.width, canvas.height,
      );
      const croppedFile = await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("The cropped picture could not be prepared."));
        }, "image/png");
      });
      const uploadUrl = await generateUploadUrl();
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": "image/png" },
        body: croppedFile,
      });
      if (!response.ok) throw new Error("The profile picture could not be uploaded.");
      const { storageId } = await response.json();
      setAvatarId(storageId);
      setAvatarPreview(URL.createObjectURL(croppedFile));
      setClearAvatar(false);
      setCropImage(null);
      setMessage("Profile picture uploaded. Save your profile to apply it.");
    } catch (uploadError) {
      setError(uploadError?.message || "The profile picture could not be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const moveCropWithKeyboard = (event) => {
    const offsets = {
      ArrowLeft: [-8, 0], ArrowRight: [8, 0],
      ArrowUp: [0, -8], ArrowDown: [0, 8],
    };
    const offset = offsets[event.key];
    if (!offset) return;
    event.preventDefault();
    setCropPan((current) => clampPan(current.x + offset[0], current.y + offset[1]));
  };

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await saveProfile({ ...form, avatarId, clearAvatar });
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
          <button
            type="button"
            onClick={() => setPhotoMenuOpen(true)}
            aria-label="Manage profile picture"
            title="View, change or remove profile picture"
            style={{
            width: 76, height: 76, borderRadius: "50%", overflow: "hidden", flexShrink: 0,
            display: "grid", placeItems: "center", background: "var(--accentBg)",
            color: "var(--accent)", fontSize: 24, fontWeight: 900,
            padding: 0, border: "2px solid var(--cardBorder)", cursor: "pointer",
          }}>
            {avatarPreview
              ? <img src={avatarPreview} alt={`${profile.displayName} profile`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              : initials}
          </button>
          {photoMenuOpen && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Profile picture options"
              onClick={(event) => {
                if (event.target === event.currentTarget) setPhotoMenuOpen(false);
              }}
              style={{
                position: "fixed", inset: 0, zIndex: 1000, display: "grid",
                placeItems: "center", padding: 20, background: "rgba(0,0,0,0.55)",
              }}
            >
              <div style={{ ...card, width: "min(100%, 340px)", padding: 22, display: "grid", gap: 10 }}>
                <div style={{ fontSize: 16, fontWeight: 850, marginBottom: 4 }}>Profile picture</div>
                {avatarPreview && (
                  <button type="button" onClick={() => { setPhotoMenuOpen(false); setViewPhotoOpen(true); }} style={{ ...btn(false), padding: "10px 12px", textAlign: "left" }}>
                    View picture
                  </button>
                )}
                <button type="button" onClick={() => { setPhotoMenuOpen(false); avatarFileInput.current?.click(); }} disabled={uploading} style={{ ...btn(false), padding: "10px 12px", textAlign: "left" }}>
                  Change picture
                </button>
                {avatarPreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarId(undefined);
                      setAvatarPreview("");
                      setClearAvatar(true);
                      setPhotoMenuOpen(false);
                      setMessage("Profile picture removed. Save your profile to apply the change.");
                    }}
                    disabled={uploading}
                    style={{ ...btn(false), padding: "10px 12px", textAlign: "left", color: "var(--danger)" }}
                  >
                    Remove picture
                  </button>
                )}
                <button type="button" onClick={() => setPhotoMenuOpen(false)} style={{ ...btn(false), padding: "10px 12px", textAlign: "left" }}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          {viewPhotoOpen && avatarPreview && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Profile picture preview"
              onClick={() => setViewPhotoOpen(false)}
              onKeyDown={(event) => { if (event.key === "Escape") setViewPhotoOpen(false); }}
              style={{
                position: "fixed", inset: 0, zIndex: 1001, display: "grid",
                placeItems: "center", padding: 24, background: "rgba(0,0,0,0.8)", cursor: "zoom-out",
              }}
            >
              <img
                src={avatarPreview}
                alt={`${profile.displayName} profile picture`}
                style={{ maxWidth: "min(90vw, 640px)", maxHeight: "80vh", borderRadius: "50%", objectFit: "contain", boxShadow: "0 16px 64px rgba(0,0,0,0.45)" }}
              />
              <span style={{ position: "absolute", bottom: 24, color: "white", fontSize: 12 }}>Click anywhere or press Escape to close</span>
            </div>
          )}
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
          <input ref={avatarFileInput} type="file" accept="image/*" onChange={uploadAvatar} disabled={uploading} />
          <span style={{ fontSize: 11, color: "var(--textMuted)" }}>Image files up to 5 MB. Position and zoom your face in the circular frame before applying.</span>
        </label>

        {cropImage && (
          <div style={{ display: "grid", justifyItems: "start", gap: 12, padding: 16, borderRadius: 12, background: "var(--inputBg)" }}>
            <div style={{ fontSize: 13, fontWeight: 800 }}>Position your profile picture</div>
            <div
              role="application"
              aria-label="Profile picture crop area. Drag to reposition, or use the arrow keys."
              tabIndex={0}
              onKeyDown={moveCropWithKeyboard}
              onPointerDown={(event) => {
                if (!cropImage.width || !cropImage.height) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                cropDrag.current = { x: event.clientX, y: event.clientY, pan: cropPan };
              }}
              onPointerMove={(event) => {
                if (!cropDrag.current) return;
                setCropPan(clampPan(
                  cropDrag.current.pan.x + event.clientX - cropDrag.current.x,
                  cropDrag.current.pan.y + event.clientY - cropDrag.current.y,
                ));
              }}
              onPointerUp={() => { cropDrag.current = null; }}
              onPointerCancel={() => { cropDrag.current = null; }}
              style={{
                position: "relative", width: cropSize, height: cropSize, overflow: "hidden",
                borderRadius: "50%", border: "3px solid var(--accent)", cursor: "grab",
                touchAction: "none", background: "var(--bgSub)", outlineOffset: 3,
              }}
            >
              <img
                src={cropImage.src}
                alt="Adjustable profile picture crop"
                draggable="false"
                onLoad={(event) => {
                  const { naturalWidth, naturalHeight } = event.currentTarget;
                  const loadedSrc = event.currentTarget.getAttribute("src");
                  setCropImage((current) => current?.src === loadedSrc
                    ? { ...current, width: naturalWidth, height: naturalHeight }
                    : current);
                }}
                style={{
                  position: "absolute", maxWidth: "none", maxHeight: "none", userSelect: "none",
                  width: cropImage.width ? cropImage.width * cropScale : "auto",
                  height: cropImage.height ? cropImage.height * cropScale : "auto",
                  left: cropImageLeft, top: cropImageTop, pointerEvents: "none",
                }}
              />
            </div>
            <label style={{ display: "grid", gap: 5, width: "min(100%, 256px)" }}>
              <span style={{ ...lbl, textTransform: "none" }}>Zoom</span>
              <input
                type="range" min="1" max="3" step="0.01" value={cropZoom}
                aria-label="Zoom profile picture"
                onChange={(event) => {
                  const zoom = Number(event.target.value);
                  setCropZoom(zoom);
                  setCropPan((current) => clampPan(current.x, current.y, zoom));
                }}
              />
            </label>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button type="button" onClick={() => setCropPan({ x: 0, y: 0 })} style={{ ...btn(false), padding: "8px 12px" }}>
                Center image
              </button>
              <button type="button" onClick={() => setCropImage(null)} disabled={uploading} style={{ ...btn(false), padding: "8px 12px" }}>
                Cancel
              </button>
              <button type="button" onClick={uploadCroppedAvatar} disabled={uploading || !cropImage.width} style={{ ...btn(true), padding: "8px 12px", opacity: uploading || !cropImage.width ? 0.65 : 1 }}>
                {uploading ? "Uploading…" : "Use this picture"}
              </button>
            </div>
            <span style={{ fontSize: 11, color: "var(--textMuted)" }}>Drag the image inside the circle, adjust zoom, then apply. You can also use arrow keys to position it.</span>
          </div>
        )}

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
