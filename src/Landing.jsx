import { useState, useEffect } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { ConvexError } from "convex/values";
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

const O = "#F97316";
const O_DIM = "rgba(249,115,22,0.12)";
const O_BORDER = "rgba(249,115,22,0.25)";

// Sign-in backdrop — a single still, served from /public.
const SIGNIN_BG = "/signin-1.webp";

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

  // The create-password form only exists for invited users — sign-up without
  // an invitation token is rejected by the backend.
  const creating = mode === "signUp" && invited;
  const forgot = mode === "forgotEmail" || mode === "forgotCode";

  function switchMode(next) {
    setMode(next); setErrMsg(""); setInfoMsg("");
    setPassword(""); setConfirm("");
    setCode(""); setNewPassword(""); setNewConfirm("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!email.trim() || !password) return;
    if (creating) {
      if (password !== confirm) { setErrMsg("Passwords do not match."); return; }
      if (password.length < 8)  { setErrMsg("Password must be at least 8 characters."); return; }
    }
    setLoading(true); setErrMsg("");
    try {
      await signIn("password", {
        email: email.trim().toLowerCase(),
        password,
        flow: creating ? "signUp" : "signIn",
        ...(creating ? { inviteToken: INVITE_PARAMS.token } : {}),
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
        setErrMsg(String(err.data ?? "") || "Something went wrong. Please try again.");
      } else if (!creating) {
        setErrMsg("Incorrect email or password.");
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
    width:"100%", padding:"11px 14px",
    background:"#1A1A1A", border:"1.5px solid rgba(255,255,255,0.08)",
    borderRadius:10, fontSize:15, color:"#fff",
    outline:"none", boxSizing:"border-box", fontFamily:"inherit",
    transition:"border-color 0.15s",
  };
  const labelStyle = {
    display:"block", fontSize:10, fontWeight:700,
    color:"rgba(255,255,255,0.38)", letterSpacing:1.5,
    textTransform:"uppercase", marginBottom:6,
  };
  const focusHandlers = {
    onFocus: e=>e.target.style.borderColor=O_BORDER,
    onBlur:  e=>e.target.style.borderColor="rgba(255,255,255,0.08)",
  };
  const submitBtnStyle = (disabled) => ({
    marginTop:16, width:"100%", padding:"13px 24px",
    background: disabled ? "rgba(255,255,255,0.06)" : O,
    color: disabled ? "rgba(255,255,255,0.25)" : "#fff",
    border:"none", borderRadius:10, fontSize:14, fontWeight:700,
    cursor: disabled ? "default" : "pointer", letterSpacing:0.5,
    transition:"background 0.15s, opacity 0.15s", fontFamily:"inherit",
  });

  const disabled = loading || !email.trim() || !password || (creating && !confirm);
  const disabledRequest = loading || !email.trim();
  const disabledVerify  = loading || !code.trim() || !newPassword || !newConfirm;

  return (
    /*
     * One screen, never scrolled.
     *
     * 100dvh rather than 100vh: on mobile browsers the address bar is counted
     * in vh, so a 100vh page is taller than what is actually visible and the
     * sign-in card ends up pushed under the chrome. dvh tracks the real
     * viewport as that bar shows and hides, with vh kept above it as the
     * fallback for anything that does not know dvh.
     *
     * The column centres its content and the card itself scrolls if a short
     * screen genuinely cannot fit it — the page stays fixed, the overflow is
     * contained rather than denied. A form you cannot reach the bottom of is
     * worse than one that scrolls internally.
     */
    <div style={{
      height:"100vh", minHeight:"100dvh", maxHeight:"100dvh",
      background:"#080808", color:"#fff", fontFamily:"'Lato', sans-serif",
      overflow:"hidden", position:"relative",
      display:"flex", flexDirection:"column",
    }}>

      {/*
        One still image, not a carousel.

        A backdrop that changes every seven seconds competes with the form for
        attention on a screen where there is exactly one thing to do, and it
        makes every foreground colour a compromise across three different
        photographs. A single frame is a known quantity: the scrim, the type
        and the header can all be tuned against it once and stay right.
      */}
      <div style={{ position:"fixed", inset:0, zIndex:0, pointerEvents:"none", background:"#080808" }}>
        <div style={{
          position:"absolute", inset:0,
          backgroundImage:`url(${SIGNIN_BG})`,
          backgroundSize:"cover", backgroundPosition:"center",
        }}/>
        {/* Darkening overlay keeps foreground text legible */}
        {/*
          A much lighter scrim than before — it ran 0.82 to 0.94 opacity, which
          left the photograph as a barely-visible texture.
          The image is meant to be seen, so it is now 0.34 to 0.58, deepening
          towards the bottom only as far as the sign-in card needs to stay
          legible against it.
        */}
        <div style={{ position:"absolute", inset:0, background:"linear-gradient(180deg, rgba(8,8,8,0.34) 0%, rgba(8,8,8,0.44) 45%, rgba(8,8,8,0.58) 100%)" }}/>
      </div>

      {/* ── Decorative glows ── */}
      <div style={{ position:"fixed", top:-200, right:-200, width:600, height:600, borderRadius:"50%", background:"radial-gradient(circle, rgba(249,115,22,0.07) 0%, transparent 65%)", pointerEvents:"none", zIndex:0 }}/>
      <div style={{ position:"fixed", bottom:-150, left:-150, width:450, height:450, borderRadius:"50%", background:"radial-gradient(circle, rgba(249,115,22,0.04) 0%, transparent 65%)", pointerEvents:"none", zIndex:0 }}/>

      {/* ── Nav ── */}
      {/*
        The bar sits on its own solid ground rather than over the photograph.
        Small type on a rotating image is legible against one frame and lost
        against the next — the contrast changes underneath it every seven
        seconds, and nothing you choose is right for all three. A flat surface
        makes it a constant.

        flexShrink:0 so the bars keep their height and the form takes the
        remainder, rather than all three sharing the squeeze on a short screen.
      */}
      <nav style={{ position:"relative", zIndex:10, flexShrink:0, background:"transparent", display:"flex", alignItems:"center", justifyContent:"space-between", padding: isMobile ? "14px 20px" : "18px 56px", borderBottom:"1px solid rgba(255,255,255,0.07)" }}>
        <div style={{ display:"flex", alignItems:"center", gap:11 }}>
          <div style={{ width:34, height:34, background:O, borderRadius:8, display:"flex", alignItems:"center", justifyContent:"center", fontSize:15, fontWeight:900, color:"#fff", flexShrink:0 }}>V</div>
          <div>
            <div style={{ fontSize:16, fontWeight:900, letterSpacing:3, lineHeight:1 }}>VANTA</div>
            <div style={{ fontSize:8, letterSpacing:2.5, color:"rgba(255,255,255,0.45)", textTransform:"uppercase", marginTop:2 }}>by Trium</div>
          </div>
        </div>
        <div style={{ fontSize:10, color:"rgba(255,255,255,0.42)", letterSpacing:1, textTransform:"uppercase" }}>Internal Platform</div>
      </nav>

      {/*
        The hero — pill badge, headline, description and the three stat
        columns — is gone. This is a sign-in page for a team that already knows
        what Vanta is; the copy was selling the product to people who use it
        daily, and it was also the reason the page had to scroll.

        The form now takes the remaining height and centres in it, so the one
        thing anyone comes here to do sits where the eye lands.
      */}
      {/*
        Centred with auto margins, not justify-content.
        `justify-content: center` on a scrolling flex container clips the
        overflow at *both* ends and makes the clipped part unreachable — which
        is exactly why the line under the sign-in button was cut off on a
        phone. An auto margin centres while there is room and collapses to zero
        when there is not, so the content stays scrollable to its last pixel.
      */}
      <section style={{
        position:"relative", zIndex:10, width:"100%",
        flex:1, minHeight:0, overflowY:"auto",
        display:"flex", flexDirection:"column",
        padding: isMobile ? "16px 18px 24px" : "24px",
      }}>
        <div style={{ width:"100%", maxWidth:440, margin:"auto" }}>

        <div style={{ background:"#111111", border:"1px solid rgba(255,255,255,0.07)", borderRadius:20, overflow:"hidden", boxShadow:"0 32px 80px rgba(0,0,0,0.6), 0 0 0 1px rgba(249,115,22,0.04)" }}>

          {/* Orange top accent bar */}
          <div style={{ height:3, background:`linear-gradient(to right, transparent, ${O}, transparent)` }}/>

          {/* Tighter than the original: the card was proportioned for a page
              that scrolled, and on a phone in portrait those margins were the
              difference between fitting and not. */}
          <div style={{ padding: isMobile ? "22px 20px 24px" : "32px 36px 34px" }}>

            <div style={{ marginBottom:28 }}>
              <h2 style={{ fontSize:20, fontWeight:800, color:"#fff", margin:"0 0 8px", letterSpacing:"-0.3px" }}>
                {creating ? "Create your password"
                  : mode === "forgotEmail" ? "Reset your password"
                  : mode === "forgotCode"  ? "Enter your code"
                  : "Welcome back"}
              </h2>
              <p style={{ fontSize:13, color:"rgba(255,255,255,0.38)", lineHeight:1.65, margin:0 }}>
                {creating
                  ? <>You've been approved for Vanta. Set a password for <span style={{ color:O, fontWeight:700 }}>{email || "your email"}</span> to activate your account.</>
                  : mode === "forgotEmail"
                  ? "Enter the email on your Vanta account and we'll send a 6-digit code to reset your password."
                  : mode === "forgotCode"
                  ? (infoMsg || "Enter the code we sent, along with a new password.")
                  : "Sign in to review your pipeline, portfolio signals and investment priorities."}
              </p>
            </div>

            {/* ── Sign in / create password ── */}
            {!forgot && (
              <form onSubmit={handleSubmit}>
                <div style={{ marginBottom:16 }}>
                  <label style={labelStyle}>Email address</label>
                  <input type="email" value={email} onChange={e=>setEmail(e.target.value)}
                    placeholder="you@trium.ng" required disabled={loading || (creating && !!INVITE_PARAMS.email)}
                    style={{ ...inputStyle, opacity: creating && INVITE_PARAMS.email ? 0.65 : 1 }}
                    {...focusHandlers}
                  />
                </div>

                <div style={{ marginBottom: creating ? 16 : 8 }}>
                  <div style={{ display:"flex", alignItems:"baseline", justifyContent:"space-between" }}>
                    <label style={labelStyle}>Password</label>
                    {!creating && (
                      <button type="button" onClick={()=>{ switchMode("forgotEmail"); }}
                        style={{ background:"none", border:"none", color:"rgba(255,255,255,0.4)", cursor:"pointer", fontSize:11.5, fontFamily:"inherit", marginBottom:8, padding:0 }}>
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <PasswordInput value={password} onChange={e=>setPassword(e.target.value)}
                    placeholder={creating ? "Min. 8 characters" : "••••••••"} required disabled={loading}
                    style={inputStyle}
                    {...focusHandlers}
                  />
                </div>

                {creating && (
                  <div>
                    <label style={labelStyle}>Confirm password</label>
                    <PasswordInput value={confirm} onChange={e=>setConfirm(e.target.value)}
                      placeholder="Re-enter password" required disabled={loading}
                      style={inputStyle}
                      {...focusHandlers}
                    />
                  </div>
                )}

                {errMsg && (
                  <div style={{ display:"flex", alignItems:"flex-start", gap:8, background:"rgba(239,68,68,0.08)", border:"1px solid rgba(239,68,68,0.2)", borderRadius:8, padding:"10px 14px", marginTop:14 }}>
                    <span style={{ color:"#F97316", fontSize:13, lineHeight:1.5 }}>{errMsg}</span>
                  </div>
                )}

                <button type="submit" disabled={disabled} style={submitBtnStyle(disabled)}>
                  {loading
                    ? (creating ? "Creating your account…" : "Signing in…")
                    : (creating ? "Create password & sign in →" : "Sign in →")}
                </button>
              </form>
            )}

            {/* ── Forgot password, step 1: request a code ── */}
            {mode === "forgotEmail" && (
              <form onSubmit={handleRequestCode}>
                <div>
                  <label style={labelStyle}>Email address</label>
                  <input type="email" value={email} onChange={e=>setEmail(e.target.value)}
                    placeholder="you@trium.ng" required disabled={loading}
                    style={inputStyle} autoFocus
                    {...focusHandlers}
                  />
                </div>

                {errMsg && (
                  <div style={{ display:"flex", alignItems:"flex-start", gap:8, background:"rgba(239,68,68,0.08)", border:"1px solid rgba(239,68,68,0.2)", borderRadius:8, padding:"10px 14px", marginTop:14 }}>
                    <span style={{ color:"#F97316", fontSize:13, lineHeight:1.5 }}>{errMsg}</span>
                  </div>
                )}

                <button type="submit" disabled={disabledRequest} style={submitBtnStyle(disabledRequest)}>
                  {loading ? "Sending code…" : "Send reset code →"}
                </button>
              </form>
            )}

            {/* ── Forgot password, step 2: code + new password ── */}
            {mode === "forgotCode" && (
              <form onSubmit={handleVerifyCode}>
                <div style={{ marginBottom:16 }}>
                  <label style={labelStyle}>6-digit code</label>
                  <input
                    value={code}
                    onChange={e=>setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                    placeholder="000000" required disabled={loading} autoFocus
                    inputMode="numeric" autoComplete="one-time-code" maxLength={6}
                    style={{ ...inputStyle, letterSpacing:6, fontVariantNumeric:"tabular-nums" }}
                    {...focusHandlers}
                  />
                </div>

                <div style={{ marginBottom:16 }}>
                  <label style={labelStyle}>New password</label>
                  <PasswordInput value={newPassword} onChange={e=>setNewPassword(e.target.value)}
                    placeholder="Min. 8 characters" required disabled={loading}
                    style={inputStyle}
                    {...focusHandlers}
                  />
                </div>

                <div>
                  <label style={labelStyle}>Confirm new password</label>
                  <PasswordInput value={newConfirm} onChange={e=>setNewConfirm(e.target.value)}
                    placeholder="Re-enter new password" required disabled={loading}
                    style={inputStyle}
                    {...focusHandlers}
                  />
                </div>

                {errMsg && (
                  <div style={{ display:"flex", alignItems:"flex-start", gap:8, background:"rgba(239,68,68,0.08)", border:"1px solid rgba(239,68,68,0.2)", borderRadius:8, padding:"10px 14px", marginTop:14 }}>
                    <span style={{ color:"#F97316", fontSize:13, lineHeight:1.5 }}>{errMsg}</span>
                  </div>
                )}

                <button type="submit" disabled={disabledVerify} style={submitBtnStyle(disabledVerify)}>
                  {loading ? "Resetting…" : "Reset password & sign in →"}
                </button>

                <button type="button" onClick={handleRequestCode} disabled={loading}
                  style={{ marginTop:14, width:"100%", background:"none", border:"none", color:"rgba(255,255,255,0.4)", cursor: loading ? "default" : "pointer", fontSize:12.5, fontFamily:"inherit", padding:0, textAlign:"center" }}>
                  Didn't get it? Send a new code
                </button>
              </form>
            )}

            <div style={{ marginTop:20, paddingTop:18, borderTop:"1px solid rgba(255,255,255,0.06)", textAlign:"center" }}>
              {creating ? (
                <p style={{ fontSize:13, color:"rgba(255,255,255,0.3)", margin:0 }}>
                  Already have an account?{" "}
                  <button onClick={()=>switchMode("signIn")} style={{ background:"none", border:"none", color:O, cursor:"pointer", fontSize:13, fontWeight:700, padding:0, fontFamily:"inherit" }}>
                    Sign in
                  </button>
                </p>
              ) : forgot ? (
                <p style={{ fontSize:13, color:"rgba(255,255,255,0.3)", margin:0 }}>
                  Remembered it after all?{" "}
                  <button onClick={()=>switchMode("signIn")} style={{ background:"none", border:"none", color:O, cursor:"pointer", fontSize:13, fontWeight:700, padding:0, fontFamily:"inherit" }}>
                    Sign in
                  </button>
                </p>
              ) : invited ? (
                <p style={{ fontSize:13, color:"rgba(255,255,255,0.3)", margin:0 }}>
                  Here from an invitation email?{" "}
                  <button onClick={()=>switchMode("signUp")} style={{ background:"none", border:"none", color:O, cursor:"pointer", fontSize:13, fontWeight:700, padding:0, fontFamily:"inherit" }}>
                    Create your password
                  </button>
                </p>
              ) : (
                <p style={{ fontSize:13, color:"rgba(255,255,255,0.3)", margin:0 }}>
                  New to Vanta? Access is by invitation — ask your administrator to approve you
                  from Team Access and you'll receive a password-setup email.
                </p>
              )}
            </div>
          </div>
        </div>

          <p style={{ fontSize:11, color:"rgba(255,255,255,0.28)", margin:"18px 0 0", textAlign:"center", letterSpacing:0.3 }}>
            Access restricted to authorised Trium team members only
          </p>
        </div>
      </section>


      {/* ── Footer ── */}
      <footer style={{ position:"relative", zIndex:10, flexShrink:0, background:"#0B0B0B", borderTop:"1px solid rgba(255,255,255,0.07)", padding: isMobile ? "12px 20px" : "16px 56px", display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:10 }}>
        <div style={{ display:"flex", alignItems:"center", gap:9 }}>
          <div style={{ width:22, height:22, background:O, borderRadius:5, display:"flex", alignItems:"center", justifyContent:"center", fontSize:10, fontWeight:900 }}>V</div>
          <span style={{ fontSize:11, fontWeight:800, letterSpacing:2, color:"rgba(255,255,255,0.5)" }}>VANTA</span>
        </div>
        <span style={{ fontSize:10, color:"rgba(255,255,255,0.38)", letterSpacing:0.3 }}>
          © {new Date().getFullYear()} Trium Limited · Confidential &amp; Proprietary
        </span>
      </footer>
    </div>
  );
}
