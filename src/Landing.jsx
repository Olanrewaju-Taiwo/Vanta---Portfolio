import { useState, useEffect } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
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

// Rotating sign-in backdrop — served from /public, cross-fade every 7 s
const SIGNIN_BGS = ["/signin-1.webp", "/signin-2.webp", "/signin-3.webp"];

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

  // Rotating background — advance every 7 s
  const [bgIdx, setBgIdx] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setBgIdx((i) => (i + 1) % SIGNIN_BGS.length), 7000);
    return () => clearInterval(t);
  }, []);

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
      const msg = err.message || "";
      if (!creating && msg.toLowerCase().includes("invalid"))
        setErrMsg("Incorrect email or password.");
      else if (msg.includes("authorised"))
        setErrMsg(msg);
      else if (msg.includes("invitation"))
        setErrMsg("This invitation is invalid or has expired. Ask a Vanta administrator to send a new one.");
      else if (creating && (msg.includes("already") || msg.includes("exists")))
        setErrMsg("An account with this email already exists — sign in with your password instead.");
      else
        setErrMsg(msg || "Something went wrong. Please try again.");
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
      const msg = err.message || "";
      // An unrecognised email fails the same way as a real one succeeding —
      // this screen should not be usable to check who has a Vanta account.
      if (msg.includes("InvalidAccountId")) {
        setMode("forgotCode");
        setInfoMsg(`If ${target} has a Vanta account, a 6-digit code has been sent. It expires in about 15 minutes.`);
      } else {
        setErrMsg(msg || "Could not send the reset code. Please try again.");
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
    width:"100%", padding:"13px 16px",
    background:"#1A1A1A", border:"1.5px solid rgba(255,255,255,0.08)",
    borderRadius:10, fontSize:15, color:"#fff",
    outline:"none", boxSizing:"border-box", fontFamily:"inherit",
    transition:"border-color 0.15s",
  };
  const labelStyle = {
    display:"block", fontSize:10, fontWeight:700,
    color:"rgba(255,255,255,0.38)", letterSpacing:1.5,
    textTransform:"uppercase", marginBottom:8,
  };
  const focusHandlers = {
    onFocus: e=>e.target.style.borderColor=O_BORDER,
    onBlur:  e=>e.target.style.borderColor="rgba(255,255,255,0.08)",
  };
  const submitBtnStyle = (disabled) => ({
    marginTop:22, width:"100%", padding:"14px 24px",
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
    <div style={{ minHeight:"100vh", background:"#080808", color:"#fff", fontFamily:"'Lato', sans-serif", overflowX:"hidden", position:"relative" }}>

      {/* ── Rotating background imagery ── */}
      <div style={{ position:"fixed", inset:0, zIndex:0, pointerEvents:"none", background:"#080808" }}>
        {SIGNIN_BGS.map((src, i) => (
          <div key={src} style={{
            position:"absolute", inset:0,
            backgroundImage:`url(${src})`,
            backgroundSize:"cover", backgroundPosition:"center",
            opacity: i === bgIdx ? 1 : 0,
            transition:"opacity 1.6s ease-in-out",
          }}/>
        ))}
        {/* Darkening overlay keeps foreground text legible */}
        <div style={{ position:"absolute", inset:0, background:"linear-gradient(180deg, rgba(8,8,8,0.82) 0%, rgba(8,8,8,0.88) 50%, rgba(8,8,8,0.94) 100%)" }}/>
      </div>

      {/* ── Decorative glows ── */}
      <div style={{ position:"fixed", top:-200, right:-200, width:600, height:600, borderRadius:"50%", background:"radial-gradient(circle, rgba(249,115,22,0.07) 0%, transparent 65%)", pointerEvents:"none", zIndex:0 }}/>
      <div style={{ position:"fixed", bottom:-150, left:-150, width:450, height:450, borderRadius:"50%", background:"radial-gradient(circle, rgba(249,115,22,0.04) 0%, transparent 65%)", pointerEvents:"none", zIndex:0 }}/>

      {/* ── Nav ── */}
      <nav style={{ position:"relative", zIndex:10, display:"flex", alignItems:"center", justifyContent:"space-between", padding: isMobile ? "20px 24px" : "24px 56px", borderBottom:"1px solid rgba(255,255,255,0.05)" }}>
        <div style={{ display:"flex", alignItems:"center", gap:11 }}>
          <div style={{ width:34, height:34, background:O, borderRadius:8, display:"flex", alignItems:"center", justifyContent:"center", fontSize:15, fontWeight:900, color:"#fff", flexShrink:0 }}>V</div>
          <div>
            <div style={{ fontSize:16, fontWeight:900, letterSpacing:3, lineHeight:1 }}>VANTA</div>
            <div style={{ fontSize:8, letterSpacing:2.5, color:"rgba(255,255,255,0.28)", textTransform:"uppercase", marginTop:2 }}>by Trium</div>
          </div>
        </div>
        <div style={{ fontSize:10, color:"rgba(255,255,255,0.22)", letterSpacing:1, textTransform:"uppercase" }}>Internal Platform</div>
      </nav>

      {/* ── Hero ── */}
      <section style={{ position:"relative", zIndex:10, maxWidth:780, margin:"0 auto", padding: isMobile ? "64px 24px 52px" : "96px 48px 72px", textAlign:"center" }}>

        {/* Pill badge */}
        <div style={{ display:"inline-flex", alignItems:"center", gap:8, background:O_DIM, border:`1px solid ${O_BORDER}`, borderRadius:20, padding:"6px 16px", marginBottom:32 }}>
          <span style={{ width:6, height:6, borderRadius:"50%", background:O, display:"inline-block", flexShrink:0 }}/>
          <span style={{ fontSize:10, color:O, fontWeight:700, letterSpacing:2, textTransform:"uppercase" }}>Venture operations · Trium Limited</span>
        </div>

        <h1 style={{ fontSize: isMobile ? 36 : 62, fontWeight:900, lineHeight:1.06, letterSpacing:"-1.5px", margin:"0 0 28px", color:"#fff" }}>
          One operating view for<br/>
          <span style={{ color:O }}>venture builders</span><br/>
          and investment teams.
        </h1>

        <p style={{ fontSize: isMobile ? 15 : 17, lineHeight:1.85, color:"rgba(255,255,255,0.45)", maxWidth:540, margin:"0 auto 56px" }}>
          Vanta brings incubation pipelines, portfolio performance, capital deployment and investment decisions into one trusted workspace for the Digital Incubation and Investment teams.
        </p>

        {/* Stats */}
        <div style={{ display:"flex", justifyContent:"center", gap: isMobile ? 28 : 72, flexWrap:"wrap" }}>
          {[["01","Shared portfolio view"], ["02","Decision-ready pipeline"], ["03","Capital visibility"]].map(([val, label]) => (
            <div key={label} style={{ textAlign:"center" }}>
              <div style={{ fontSize: isMobile ? 30 : 40, fontWeight:900, color:O, lineHeight:1, letterSpacing:"-1px" }}>{val}</div>
              <div style={{ fontSize:10, color:"rgba(255,255,255,0.3)", marginTop:8, letterSpacing:1, textTransform:"uppercase" }}>{label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Thin divider with centre dot ── */}
      <div style={{ position:"relative", zIndex:10, display:"flex", alignItems:"center", justifyContent:"center", margin: isMobile ? "0 24px 48px" : "0 56px 56px" }}>
        <div style={{ flex:1, height:1, background:"linear-gradient(to right, transparent, rgba(255,255,255,0.08), transparent)" }}/>
        <div style={{ width:7, height:7, borderRadius:"50%", background:O, margin:"0 16px", flexShrink:0, boxShadow:`0 0 12px ${O}` }}/>
        <div style={{ flex:1, height:1, background:"linear-gradient(to right, transparent, rgba(255,255,255,0.08), transparent)" }}/>
      </div>

      {/* ── Auth form ── */}
      <section style={{ position:"relative", zIndex:10, maxWidth:440, margin:"0 auto", padding: isMobile ? "0 20px 80px" : "0 24px 100px" }}>

        <div style={{ background:"#111111", border:"1px solid rgba(255,255,255,0.07)", borderRadius:20, overflow:"hidden", boxShadow:"0 32px 80px rgba(0,0,0,0.6), 0 0 0 1px rgba(249,115,22,0.04)" }}>

          {/* Orange top accent bar */}
          <div style={{ height:3, background:`linear-gradient(to right, transparent, ${O}, transparent)` }}/>

          <div style={{ padding: isMobile ? "32px 28px 36px" : "40px 40px 44px" }}>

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

        <p style={{ fontSize:11, color:"rgba(255,255,255,0.18)", marginTop:18, textAlign:"center", letterSpacing:0.3 }}>
          Access restricted to authorised Trium team members only
        </p>
      </section>

      {/* ── Capabilities strip ── */}
      <section style={{ position:"relative", zIndex:10, borderTop:"1px solid rgba(255,255,255,0.05)", padding: isMobile ? "36px 24px" : "44px 56px" }}>
        <div style={{ maxWidth:900, margin:"0 auto", display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: isMobile ? 20 : 32 }}>
          {[
            ["◈", "Digital incubation", "Move ideas from intake through validation and stage-gate review with a clear evidence trail."],
            ["◎", "Investment oversight", "See capital deployment, venture health, decisions and follow-ups in one executive view."],
            ["◇", "Portfolio intelligence", "Give every review meeting a current, shared picture of priorities, risk and next action."],
          ].map(([icon, title, desc]) => (
            <div key={title} style={{ display:"flex", gap:14, alignItems:"flex-start" }}>
              <div style={{ fontSize:18, color:O, flexShrink:0, lineHeight:1, marginTop:2 }}>{icon}</div>
              <div>
                <div style={{ fontSize:13, fontWeight:700, color:"#fff", marginBottom:6, letterSpacing:"-0.2px" }}>{title}</div>
                <div style={{ fontSize:12, color:"rgba(255,255,255,0.35)", lineHeight:1.7 }}>{desc}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Footer ── */}
      <footer style={{ position:"relative", zIndex:10, borderTop:"1px solid rgba(255,255,255,0.05)", padding: isMobile ? "20px 24px" : "20px 56px", display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:10 }}>
        <div style={{ display:"flex", alignItems:"center", gap:9 }}>
          <div style={{ width:22, height:22, background:O, borderRadius:5, display:"flex", alignItems:"center", justifyContent:"center", fontSize:10, fontWeight:900 }}>V</div>
          <span style={{ fontSize:11, fontWeight:800, letterSpacing:2, color:"rgba(255,255,255,0.5)" }}>VANTA</span>
        </div>
        <span style={{ fontSize:10, color:"rgba(255,255,255,0.18)", letterSpacing:0.3 }}>
          © {new Date().getFullYear()} Trium Limited · Confidential &amp; Proprietary
        </span>
      </footer>
    </div>
  );
}
