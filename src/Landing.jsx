import { useState, useEffect } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { ConvexError } from "convex/values";
import { useConvex } from "convex/react";
import { api } from "../convex/_generated/api";
import PasswordInput from "./components/ui/PasswordInput.jsx";

function useIsMobile() {
  const [m, setM] = useState(() => window.innerWidth < 768);
  useEffect(() => {
    const fn = () => setM(window.innerWidth < 768);
    window.addEventListener("resize", fn);
    return () => window.removeEventListener("resize", fn);
  }, []);
  return m;
}

/*
 * Sign-in palette: a white, light page (after Standard Metrics' log-in card
 * and SeamlessHR's split welcome screen) with Trium orange carried in shades
 * of the brand mark (#FF6A13) rather than as a single loud colour.
 *
 *   50/100  tinted surfaces — the welcome panel, the invitation note
 *   200     soft borders and the preview's halo
 *   500     the brand itself — the logo, small marks
 *   600     the primary button (white text reads on it)
 *   700     links and inline emphasis on white (text-contrast safe)
 */
const OR = {
  50:  "#FFF6F0",
  100: "#FFEADC",
  200: "#FFD3B6",
  300: "#FFB283",
  500: "#FF6A13",
  600: "#E8590C",
  700: "#C2460A",
};
const INK   = "#0F172A";
const BODY  = "#475569";
const MUTED = "#64748B";
const FAINT = "#94A3B8";
const LINE  = "#E2E8F0";
const FOCUS_RING = "0 0 0 3px rgba(255,106,19,0.18)";

// Invitation parameters arrive via the emailed link: /?invite=TOKEN&email=…
// Read once at module evaluation so a re-render never loses them.
const INVITE_PARAMS = (() => {
  const p = new URLSearchParams(window.location.search);
  return { token: p.get("invite") || "", email: (p.get("email") || "").trim().toLowerCase() };
})();

export default function Landing() {
  const { signIn } = useAuthActions();
  const invited = !!INVITE_PARAMS.token;
  // signIn | signUp | forgotEmail | forgotCode
  const [mode,     setMode]     = useState(invited ? "signUp" : "signIn");
  const [email,    setEmail]    = useState(INVITE_PARAMS.email);
  const [password, setPassword] = useState("");
  const [confirm,  setConfirm]  = useState("");
  const [loading,  setLoading]  = useState(false);
  const [errMsg,   setErrMsg]   = useState("");
  const isMobile = useIsMobile();

  // Forgot-password flow: request a code, then verify it against a new password.
  const [code,        setCode]        = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newConfirm,  setNewConfirm]  = useState("");
  const [infoMsg,     setInfoMsg]     = useState("");

  // Sign-up has two doors, both gated in convex/auth.ts on an approved email:
  //   creating   — arrived from the emailed invite link (token in the URL)
  //   codeSignUp — the Sign up tab, with the setup code an admin shares when
  //                the invite email never arrived
  const [setupCode,     setSetupCode]     = useState("");
  const [notRecognised, setNotRecognised] = useState(false);
  // Sign up is two steps: the email is checked first (convex/signupCheck.ts),
  // and only an approved email unlocks the setup-code and password fields.
  const [emailVerified, setEmailVerified] = useState(false);
  const convex = useConvex();
  const creating   = mode === "signUp" && invited;
  const codeSignUp = mode === "signUp" && !invited;
  const signingUp  = creating || codeSignUp;
  const checkingEmailStep = codeSignUp && !emailVerified;
  const forgot = mode === "forgotEmail" || mode === "forgotCode";

  function switchMode(next) {
    setMode(next); setErrMsg(""); setInfoMsg(""); setNotRecognised(false); setEmailVerified(false);
    setPassword(""); setConfirm(""); setSetupCode("");
    setCode(""); setNewPassword(""); setNewConfirm("");
  }

  // Sign up, step 1: is this email approved? Bounce it if not.
  async function handleEmailCheck() {
    setLoading(true); setErrMsg("");
    try {
      const status = await convex.query(api.signupCheck.status, { email: email.trim().toLowerCase() });
      if (status === "not_recognised") setNotRecognised(true);
      else if (status === "has_account") setErrMsg("You already have a Vanta account with this email. Log in instead, or use “Forgot password?” on the Log in tab if you've forgotten it.");
      else { setEmailVerified(true); setSetupCode(""); setPassword(""); setConfirm(""); }
    } catch {
      setErrMsg("We couldn't check that email just now. Please try again.");
    }
    setLoading(false);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (checkingEmailStep) { if (email.trim()) await handleEmailCheck(); return; }
    if (!email.trim() || !password) return;
    if (codeSignUp && !setupCode.trim()) { setErrMsg("Enter the setup code from your administrator."); return; }
    if (signingUp) {
      if (password !== confirm) { setErrMsg("Passwords do not match."); return; }
      if (password.length < 8)  { setErrMsg("Password must be at least 8 characters."); return; }
    }
    setLoading(true); setErrMsg("");
    try {
      await signIn("password", {
        email: email.trim().toLowerCase(),
        password,
        flow: signingUp ? "signUp" : "signIn",
        ...(creating ? { inviteToken: INVITE_PARAMS.token } : {}),
        ...(codeSignUp ? { setupCode: setupCode.trim() } : {}),
      });
      // Scrub the one-time token from the address bar after use
      if (creating) window.history.replaceState({}, "", window.location.pathname);
    } catch (err) {
      // Convex redacts a plain thrown Error's message before it reaches the
      // client in production (correctly — it stops accidental internals
      // from leaking), so text-matching against err.message only ever
      // worked here by accident, on dev's more permissive error reporting.
      // A ConvexError's data survives that redaction by design; our own
      // deliberate errors (auth.ts's sign-up gates) are thrown that way for
      // exactly this reason, so their exact wording still comes through.
      //
      // Anything else — the library's own InvalidSecret / InvalidAccountId
      // / TooManyFailedAttempts — is a plain Error and reaches here as an
      // opaque "Server Error" in production. On a sign-in attempt that's
      // overwhelmingly a wrong email or password in practice, so that's the
      // one safe assumption to fall back on rather than showing raw text.
      if (err instanceof ConvexError) {
        const data = err.data;
        if (data && typeof data === "object" && data.code === "EMAIL_NOT_RECOGNISED") {
          setNotRecognised(true);
        } else {
          const text = typeof data === "string" ? data : data?.message;
          setErrMsg(String(text ?? "") || "Something went wrong. Please try again.");
        }
      } else if (!signingUp) {
        setErrMsg("Incorrect email or password.");
      } else if (codeSignUp) {
        // Most often the account already exists (Convex Auth's own error).
        setErrMsg("We couldn't create that account. If you've already set a password, log in instead, or use “Forgot password?” to reset it.");
      } else {
        setErrMsg("Could not create your account — the invite link may already be used, or something went wrong. Please try again, or ask your administrator for a fresh invite.");
      }
    }
    setLoading(false);
  }

  // Step 1 of forgot-password: email a 6-digit code to the account's address.
  async function handleRequestCode(e) {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true); setErrMsg(""); setInfoMsg("");
    const target = email.trim().toLowerCase();
    try {
      await signIn("password", { email: target, flow: "reset" });
      setMode("forgotCode");
      setInfoMsg(`We sent a 6-digit code to ${target}. It expires in about 15 minutes.`);
    } catch (err) {
      // A ConvexError here is one we raised ourselves — the email genuinely
      // failed to send (see auth.ts's resetCodeEmail throw) — and its
      // message survives Convex's production redaction intact. Anything
      // else is the library's own plain-Error "InvalidAccountId", which
      // does not survive that redaction, but that's fine: an unrecognised
      // email is meant to fail exactly the same way as a real one
      // succeeding, so this screen can't be used to check who has a Vanta
      // account. Text-matching for that case specifically would only work
      // on dev anyway, same issue as handleSubmit above.
      if (err instanceof ConvexError) {
        setErrMsg(String(err.data ?? "") || "Could not send the reset code. Please try again.");
      } else {
        setMode("forgotCode");
        setInfoMsg(`If ${target} has a Vanta account, a 6-digit code has been sent. It expires in about 15 minutes.`);
      }
    }
    setLoading(false);
  }

  // Step 2 of forgot-password: the code plus a new password, in one call —
  // convex-auth verifies and signs in at the same time on success.
  async function handleVerifyCode(e) {
    e.preventDefault();
    if (!code.trim() || !newPassword) return;
    if (newPassword !== newConfirm) { setErrMsg("Passwords do not match."); return; }
    if (newPassword.length < 8)     { setErrMsg("Password must be at least 8 characters."); return; }
    setLoading(true); setErrMsg("");
    try {
      await signIn("password", {
        email: email.trim().toLowerCase(),
        code: code.trim(),
        newPassword,
        flow: "reset-verification",
      });
      // On success the app re-renders signed in — nothing further to do here.
    } catch {
      // Deliberately one message for a wrong code, an expired code, and an
      // unrecognised email — same reasoning as the request step above.
      setErrMsg("That code is incorrect or has expired. Request a new one below.");
    }
    setLoading(false);
  }

  const inputStyle = {
    width:"100%", padding:"11px 13px",
    background:"#FFFFFF", border:`1px solid ${LINE}`,
    borderRadius:8, fontSize:14.5, color:INK,
    outline:"none", boxSizing:"border-box", fontFamily:"inherit",
    transition:"border-color 0.15s, box-shadow 0.15s",
  };
  const labelStyle = {
    display:"block", fontSize:13, fontWeight:600,
    color:INK, marginBottom:6,
  };
  const focusHandlers = {
    onFocus: e=>{ e.target.style.borderColor=OR[500]; e.target.style.boxShadow=FOCUS_RING; },
    onBlur:  e=>{ e.target.style.borderColor=LINE;    e.target.style.boxShadow="none"; },
  };
  const submitBtnStyle = (disabled) => ({
    marginTop:18, width:"100%", padding:"12px 20px",
    background: disabled ? "#F1F5F9" : OR[600],
    color: disabled ? FAINT : "#FFFFFF",
    border:"none", borderRadius:8, fontSize:14.5, fontWeight:700,
    cursor: disabled ? "default" : "pointer",
    boxShadow: disabled ? "none" : "0 1px 2px rgba(15,23,42,0.08), 0 4px 12px -4px rgba(232,89,12,0.45)",
    transition:"background 0.15s", fontFamily:"inherit",
  });
  const hoverHandlers = (disabled) => disabled ? {} : {
    onMouseEnter: e=>{ e.currentTarget.style.background=OR[700]; },
    onMouseLeave: e=>{ e.currentTarget.style.background=OR[600]; },
  };
  const linkBtn = {
    background:"none", border:"none", color:OR[700], cursor:"pointer",
    fontSize:13, fontWeight:700, padding:0, fontFamily:"inherit",
  };
  const passwordIcons = { iconColor: FAINT, iconColorActive: OR[600] };

  const errorBox = errMsg && (
    <div role="alert" style={{ background:"#FEF2F2", border:"1px solid #FECACA", borderRadius:8, padding:"10px 12px", marginTop:14 }}>
      <span style={{ color:"#B91C1C", fontSize:13, lineHeight:1.5 }}>{errMsg}</span>
    </div>
  );

  const disabled = checkingEmailStep
    ? loading || !email.trim()
    : loading || !email.trim() || !password || (signingUp && !confirm) || (codeSignUp && !setupCode.trim());
  const disabledRequest = loading || !email.trim();
  const disabledVerify  = loading || !code.trim() || !newPassword || !newConfirm;

  const title = notRecognised ? "Hmm, we don't know this email (yet)"
    : creating ? "Create your password"
    : codeSignUp ? "Set up your account"
    : mode === "forgotEmail" ? "Reset your password"
    : mode === "forgotCode"  ? "Enter your code"
    : "Log in to your account";

  const subtitle = notRecognised
    ? <><span style={{ color:INK, fontWeight:700 }}>{email.trim().toLowerCase()}</span> isn't on Vanta's guest list. Vanta is invitation-only — no invitation, no entry, however good the coffee.</>
    : creating
    ? <>You've been approved for Vanta. Set a password for <span style={{ color:OR[700], fontWeight:700 }}>{email || "your email"}</span> to activate your account.</>
    : checkingEmailStep
    ? "Approved, but the invitation email never turned up? Start with your work email and we'll check you're on the list."
    : codeSignUp
    ? "You're on the list. Enter the setup code from your Vanta administrator and choose a password."
    : mode === "forgotEmail"
    ? "Enter the email on your Vanta account and we'll send a 6-digit code to reset your password."
    : mode === "forgotCode"
    ? (infoMsg || "Enter the code we sent, along with a new password.")
    : "Review your pipeline, portfolio signals and investment priorities.";

  /* ── The form column (right half on desktop, the whole page on mobile) ── */
  const form = (
    <div style={{ width:"100%", maxWidth:400 }}>
      <img src="/vanta-logo-horizontal.svg" alt="Vanta" height={30}
        style={{ display:"block", height:30, width:"auto", margin: isMobile ? "0 auto 28px" : "0 0 36px" }} />

      <h1 style={{ fontSize: isMobile ? 21 : 24, fontWeight:800, color:INK, margin:"0 0 8px", letterSpacing:"-0.4px", textAlign: isMobile ? "center" : "left" }}>
        {title}
      </h1>
      <p style={{ fontSize:14, color:MUTED, lineHeight:1.6, margin:"0 0 26px", textAlign: isMobile ? "center" : "left" }}>
        {subtitle}
      </p>

      {/* ── Unapproved sign-up attempt ── */}
      {notRecognised && (
        <div>
          <div style={{ background:OR[50], border:`1px solid ${OR[200]}`, borderRadius:10, padding:"14px 16px", fontSize:13.5, color:BODY, lineHeight:1.6 }}>
            <div style={{ fontWeight:700, color:INK, marginBottom:6 }}>If you believe you should have access, check that:</div>
            <ul style={{ margin:0, paddingLeft:18 }}>
              <li>You've been invited by a member of your team or your investor.</li>
              <li>You're using the exact email address your invitation was sent to.</li>
            </ul>
          </div>
          <button type="button" onClick={()=>switchMode("signIn")}
            style={{ ...submitBtnStyle(false), marginTop:18 }} {...hoverHandlers(false)}>
            Return to log in
          </button>
          <button type="button" onClick={()=>{ setNotRecognised(false); setErrMsg(""); }}
            style={{ ...linkBtn, display:"block", margin:"14px auto 0", fontWeight:600, fontSize:12.5 }}>
            Try a different email
          </button>
        </div>
      )}

      {/* ── Log in / Sign up tabs (after Standard Metrics' tabbed card) ── */}
      {!forgot && !creating && !notRecognised && (
        <div role="tablist" aria-label="Log in or sign up"
          style={{ display:"flex", borderBottom:`1px solid ${LINE}`, margin:"-6px 0 22px" }}>
          {[["signIn", "Log in"], ["signUp", "Sign up"]].map(([key, label]) => {
            const active = mode === key;
            return (
              <button key={key} type="button" role="tab" aria-selected={active}
                onClick={()=>{ if (!active) switchMode(key); }}
                style={{
                  flex:1, background:"none", border:"none", padding:"10px 0 11px", marginBottom:-1,
                  borderBottom:`2px solid ${active ? OR[600] : "transparent"}`,
                  color: active ? INK : MUTED, fontWeight: active ? 700 : 600, fontSize:14,
                  cursor: active ? "default" : "pointer", fontFamily:"inherit",
                }}>
                {label}
              </button>
            );
          })}
        </div>
      )}

      {/* ── Log in / create password / sign up with setup code ── */}
      {!forgot && !notRecognised && (
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: checkingEmailStep ? 4 : 16 }}>
            <div style={{ display:"flex", alignItems:"baseline", justifyContent:"space-between" }}>
              <label style={labelStyle} htmlFor="vanta-email">Work email</label>
              {codeSignUp && emailVerified && (
                <button type="button" onClick={()=>{ setEmailVerified(false); setErrMsg(""); }}
                  style={{ ...linkBtn, fontSize:12.5, fontWeight:600, marginBottom:6 }}>
                  Change
                </button>
              )}
            </div>
            <input id="vanta-email" type="email" value={email} onChange={e=>setEmail(e.target.value)}
              placeholder="name@trium.ng" required autoComplete="email" autoFocus={checkingEmailStep}
              disabled={loading || (creating && !!INVITE_PARAMS.email) || (codeSignUp && emailVerified)}
              style={{ ...inputStyle, ...((creating && INVITE_PARAMS.email) || (codeSignUp && emailVerified) ? { background:"#F8FAFC", color:MUTED } : {}) }}
              {...focusHandlers}
            />
          </div>

          {codeSignUp && emailVerified && (
            <div style={{ marginBottom:16 }}>
              <label style={labelStyle} htmlFor="vanta-setup-code">Setup code</label>
              <input id="vanta-setup-code" value={setupCode}
                onChange={e=>setSetupCode(e.target.value.toUpperCase().slice(0, 12))}
                placeholder="XXXX-XXXX" required disabled={loading} autoComplete="off" autoFocus
                autoCapitalize="characters" spellCheck={false}
                style={{ ...inputStyle, letterSpacing:2, fontVariantNumeric:"tabular-nums" }}
                {...focusHandlers}
              />
            </div>
          )}

          {!checkingEmailStep && (
          <div style={{ marginBottom: signingUp ? 16 : 4 }}>
            <div style={{ display:"flex", alignItems:"baseline", justifyContent:"space-between" }}>
              <label style={labelStyle} htmlFor="vanta-password">{codeSignUp ? "Choose a password" : "Password"}</label>
              {!signingUp && (
                <button type="button" onClick={()=>{ switchMode("forgotEmail"); }}
                  style={{ ...linkBtn, fontSize:12.5, fontWeight:600, marginBottom:6 }}>
                  Forgot password?
                </button>
              )}
            </div>
            <PasswordInput id="vanta-password" value={password} onChange={e=>setPassword(e.target.value)}
              placeholder={signingUp ? "Min. 8 characters" : "Enter your password"} required disabled={loading}
              autoComplete={signingUp ? "new-password" : "current-password"}
              style={inputStyle} {...passwordIcons}
              {...focusHandlers}
            />
          </div>
          )}

          {signingUp && !checkingEmailStep && (
            <div>
              <label style={labelStyle} htmlFor="vanta-confirm">Confirm password</label>
              <PasswordInput id="vanta-confirm" value={confirm} onChange={e=>setConfirm(e.target.value)}
                placeholder="Re-enter password" required disabled={loading} autoComplete="new-password"
                style={inputStyle} {...passwordIcons}
                {...focusHandlers}
              />
            </div>
          )}

          {errorBox}

          <button type="submit" disabled={disabled} style={submitBtnStyle(disabled)} {...hoverHandlers(disabled)}>
            {checkingEmailStep
              ? (loading ? "Checking…" : "Continue")
              : loading
              ? (signingUp ? "Creating your account…" : "Signing in…")
              : (creating ? "Create password & sign in" : codeSignUp ? "Create account" : "Log in")}
          </button>
        </form>
      )}

      {/* ── Forgot password, step 1: request a code ── */}
      {mode === "forgotEmail" && (
        <form onSubmit={handleRequestCode}>
          <div>
            <label style={labelStyle} htmlFor="vanta-reset-email">Work email</label>
            <input id="vanta-reset-email" type="email" value={email} onChange={e=>setEmail(e.target.value)}
              placeholder="name@trium.ng" required disabled={loading} autoComplete="email"
              style={inputStyle} autoFocus
              {...focusHandlers}
            />
          </div>

          {errorBox}

          <button type="submit" disabled={disabledRequest} style={submitBtnStyle(disabledRequest)} {...hoverHandlers(disabledRequest)}>
            {loading ? "Sending code…" : "Send reset code"}
          </button>
        </form>
      )}

      {/* ── Forgot password, step 2: code + new password ── */}
      {mode === "forgotCode" && (
        <form onSubmit={handleVerifyCode}>
          <div style={{ marginBottom:16 }}>
            <label style={labelStyle} htmlFor="vanta-code">6-digit code</label>
            <input
              id="vanta-code"
              value={code}
              onChange={e=>setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
              placeholder="000000" required disabled={loading} autoFocus
              inputMode="numeric" autoComplete="one-time-code" maxLength={6}
              style={{ ...inputStyle, letterSpacing:6, fontVariantNumeric:"tabular-nums" }}
              {...focusHandlers}
            />
          </div>

          <div style={{ marginBottom:16 }}>
            <label style={labelStyle} htmlFor="vanta-new-password">New password</label>
            <PasswordInput id="vanta-new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)}
              placeholder="Min. 8 characters" required disabled={loading} autoComplete="new-password"
              style={inputStyle} {...passwordIcons}
              {...focusHandlers}
            />
          </div>

          <div>
            <label style={labelStyle} htmlFor="vanta-new-confirm">Confirm new password</label>
            <PasswordInput id="vanta-new-confirm" value={newConfirm} onChange={e=>setNewConfirm(e.target.value)}
              placeholder="Re-enter new password" required disabled={loading} autoComplete="new-password"
              style={inputStyle} {...passwordIcons}
              {...focusHandlers}
            />
          </div>

          {errorBox}

          <button type="submit" disabled={disabledVerify} style={submitBtnStyle(disabledVerify)} {...hoverHandlers(disabledVerify)}>
            {loading ? "Resetting…" : "Reset password & sign in"}
          </button>

          <button type="button" onClick={handleRequestCode} disabled={loading}
            style={{ ...linkBtn, marginTop:14, width:"100%", fontWeight:600, fontSize:12.5, textAlign:"center", cursor: loading ? "default" : "pointer" }}>
            Didn't get it? Send a new code
          </button>
        </form>
      )}

      {/* ── Mode switch ── */}
      <div style={{ marginTop:22, textAlign:"center", fontSize:13, color:MUTED }}>
        {creating ? (
          <>Already have an account?{" "}
            <button onClick={()=>switchMode("signIn")} style={linkBtn}>Log in</button></>
        ) : notRecognised ? null : forgot ? (
          <>Remembered it after all?{" "}
            <button onClick={()=>switchMode("signIn")} style={linkBtn}>Log in</button></>
        ) : invited ? (
          <>Here from an invitation email?{" "}
            <button onClick={()=>switchMode("signUp")} style={linkBtn}>Create your password</button></>
        ) : null}
      </div>

      {/* ── Invitation note (after SeamlessHR's bottom info card) ── */}
      {(mode === "signIn" || codeSignUp) && !notRecognised && (
        <div style={{ marginTop:28, display:"flex", gap:12, alignItems:"flex-start", background:OR[50], border:`1px solid ${OR[200]}`, borderRadius:10, padding:"13px 15px" }}>
          <span className="material-symbols-outlined" aria-hidden="true"
            style={{ fontSize:20, color:OR[600], lineHeight:1, marginTop:1 }}>{codeSignUp ? "key" : "lock"}</span>
          <div>
            <div style={{ fontSize:13, fontWeight:700, color:INK, marginBottom:2 }}>
              {codeSignUp ? "Where's my setup code?" : "Access is by invitation"}
            </div>
            <div style={{ fontSize:12.5, color:BODY, lineHeight:1.55 }}>
              {codeSignUp
                ? "Your Vanta super admin can read it from Team Access → Invitations and share it with you directly. Only approved members can sign up."
                : "New to Vanta? Ask your administrator to approve you from Team Access. You'll get a password-setup email, or a setup code for the Sign up tab."}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  /* ── Welcome panel (left half on desktop): a product preview, not data ──
     The sign-in page is public, so the preview is skeleton rows and stage
     chips only — no initiative names, figures or anything from the portfolio. */
  const chipStyle = (bg, fg) => ({
    fontSize:10.5, fontWeight:700, padding:"3px 9px", borderRadius:20, background:bg, color:fg, whiteSpace:"nowrap",
  });
  const skeleton = (w, tone = "#E2E8F0") => (
    <div style={{ height:7, width:w, borderRadius:4, background:tone }} />
  );
  const previewRow = (dotColor, chip) => (
    <div style={{ display:"flex", alignItems:"center", gap:10, background:"#FFFFFF", border:`1px solid ${LINE}`, borderRadius:10, padding:"10px 12px" }}>
      <div style={{ width:26, height:26, borderRadius:8, background:dotColor, flexShrink:0 }} />
      <div style={{ flex:1, display:"flex", flexDirection:"column", gap:6 }}>
        {skeleton("62%", "#CBD5E1")}
        {skeleton("38%")}
      </div>
      {chip}
    </div>
  );

  const welcome = (
    <div style={{
      position:"relative", height:"100%", display:"flex", flexDirection:"column",
      alignItems:"center", justifyContent:"center", padding:"48px 56px",
      background:`linear-gradient(160deg, ${OR[50]} 0%, #FFFFFF 55%, ${OR[50]} 100%)`,
      borderRight:`1px solid ${OR[100]}`, overflow:"hidden",
    }}>
      {/* Halo + preview card, overlapping like SeamlessHR's illustration */}
      <div style={{ position:"relative", width:"100%", maxWidth:440, height:300, marginBottom:40 }}>
        <div style={{ position:"absolute", left:"50%", top:0, transform:"translateX(-50%)", width:280, height:280, borderRadius:"50%", background:`radial-gradient(circle at 50% 40%, ${OR[200]} 0%, ${OR[100]} 60%, ${OR[50]} 100%)` }} />
        <div aria-hidden="true" style={{
          position:"absolute", left:0, right:0, top:70,
          background:"rgba(255,255,255,0.92)", border:`1px solid ${LINE}`, borderRadius:14,
          boxShadow:"0 24px 48px -20px rgba(15,23,42,0.25)", padding:14,
        }}>
          <div style={{ display:"flex", alignItems:"center", gap:10, background:"#F8FAFC", borderRadius:9, padding:"9px 12px", marginBottom:12 }}>
            <img src="/vanta-icon.svg" alt="" width={18} height={18} />
            <span style={{ fontSize:11, fontWeight:800, letterSpacing:1.6, color:INK }}>VANTA</span>
            <span style={{ width:1, height:14, background:LINE }} />
            <span style={{ fontSize:11, color:MUTED, fontWeight:600 }}>Portfolio pipeline</span>
            <div style={{ marginLeft:"auto" }}>{skeleton(46)}</div>
          </div>
          <div style={{ display:"flex", flexDirection:"column", gap:8 }}>
            {previewRow(OR[500], <span style={chipStyle(OR[100], OR[700])}>Invested</span>)}
            {previewRow(OR[300], <span style={chipStyle("#FFF7ED", OR[600])}>MVP</span>)}
            {previewRow("#CBD5E1", <span style={chipStyle("#F1F5F9", MUTED)}>Idea</span>)}
          </div>
        </div>
      </div>

      <h2 style={{ fontSize:22, fontWeight:800, color:INK, margin:"0 0 10px", letterSpacing:"-0.3px", textAlign:"center" }}>
        Welcome to Vanta
      </h2>
      <p style={{ fontSize:14, color:BODY, lineHeight:1.7, margin:0, maxWidth:400, textAlign:"center" }}>
        Trium's venture operating system — ideas, assessments, portfolio performance and reporting in one place.
      </p>

      <div style={{ position:"absolute", bottom:24, left:0, right:0, textAlign:"center", fontSize:11.5, color:FAINT }}>
        © {new Date().getFullYear()} Trium Limited · Confidential &amp; Proprietary
      </div>
    </div>
  );

  return (
    /*
     * One screen, never scrolled at the page level.
     *
     * 100dvh rather than 100vh: on mobile browsers the address bar is counted
     * in vh, so a 100vh page is taller than what is actually visible. dvh
     * tracks the real viewport, with vh kept above it as the fallback.
     *
     * Each column scrolls on its own if a short screen cannot fit it, and the
     * form centres with auto margins rather than justify-content — a centred
     * flex child clips its overflow at both ends, an auto margin collapses to
     * zero instead so the last pixel stays reachable.
     */
    <div style={{
      height:"100vh", minHeight:"100dvh", maxHeight:"100dvh",
      background: isMobile ? "#F8FAFC" : "#FFFFFF", color:INK,
      fontFamily:"'Lato', sans-serif", overflow:"hidden",
      display:"grid", gridTemplateColumns: isMobile ? "1fr" : "minmax(0,46fr) minmax(0,54fr)",
    }}>
      {!isMobile && welcome}

      <section style={{ minHeight:0, overflowY:"auto", display:"flex", flexDirection:"column", padding: isMobile ? "28px 18px" : "40px 48px" }}>
        <div style={{ margin:"auto", width:"100%", display:"flex", flexDirection:"column", alignItems:"center" }}>
          {isMobile ? (
            /* Mobile: Standard Metrics' white card on a light grey page */
            <div style={{ width:"100%", maxWidth:420, background:"#FFFFFF", border:`1px solid ${LINE}`, borderRadius:14, padding:"28px 22px", boxShadow:"0 10px 30px -18px rgba(15,23,42,0.25)" }}>
              {form}
            </div>
          ) : form}
          <p style={{ fontSize:11.5, color:FAINT, margin:"20px 0 0", textAlign:"center" }}>
            Access restricted to authorised Trium team members only
          </p>
          {isMobile && (
            <p style={{ fontSize:11, color:FAINT, margin:"8px 0 0", textAlign:"center" }}>
              © {new Date().getFullYear()} Trium Limited · Confidential &amp; Proprietary
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
