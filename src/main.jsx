import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { ConvexReactClient } from "convex/react";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { useConvexAuth } from "convex/react";
import { Analytics } from "@vercel/analytics/react";
import App from "./App";
import Landing from "./Landing";
import ViewBoundary from "./components/ui/ViewBoundary.jsx";

const CONVEX_URL = import.meta.env.VITE_CONVEX_URL;

if (!CONVEX_URL) {
  // Convex not configured yet — render a setup prompt
  ReactDOM.createRoot(document.getElementById("root")).render(
    <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:"#F1F5F9",fontFamily:"'Lato',sans-serif",padding:24}}>
      <div style={{maxWidth:480,textAlign:"center"}}>
        <div style={{fontSize:22,fontWeight:900,letterSpacing:2,color:"#0F172A",marginBottom:8}}>VANTA</div>
        <div style={{fontSize:15,color:"#64748B",marginBottom:20,lineHeight:1.6}}>
          Convex is not configured yet.<br/>
          Add <code style={{background:"#E2E8F0",padding:"2px 6px",borderRadius:4,fontSize:13}}>VITE_CONVEX_URL</code> to your <code style={{background:"#E2E8F0",padding:"2px 6px",borderRadius:4,fontSize:13}}>.env.local</code> file and restart the dev server.
        </div>
        <div style={{fontSize:13,color:"#94A3B8"}}>See setup instructions in the project README.</div>
      </div>
    </div>
  );
} else {
  const convex = new ConvexReactClient(CONVEX_URL);

  function AuthGate() {
    const { isLoading, isAuthenticated } = useConvexAuth();
    if (isLoading) return (
      <div style={{minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",background:"#FFFFFF",fontFamily:"'Lato',sans-serif"}}>
        <div style={{textAlign:"center"}}>
          <img src="/vanta-logo-horizontal.svg" alt="Vanta" style={{height:28,width:"auto",display:"block",margin:"0 auto 12px"}}/>
          <div style={{fontSize:13,color:"#64748B"}}>Loading…</div>
        </div>
      </div>
    );
    if (!isAuthenticated) return <Landing />;
    return <App />;
  }

  ReactDOM.createRoot(document.getElementById("root")).render(
    // Clean paths rather than #/. Vercel already rewrites every non-asset
    // path to index.html, and Vite's dev server does the same, so a deep link
    // or a refresh resolves without a hash.
    <BrowserRouter>
      <ConvexAuthProvider client={convex}>
        <ViewBoundary label="Vanta">
          <AuthGate />
        </ViewBoundary>
        <Analytics />
      </ConvexAuthProvider>
    </BrowserRouter>
  );
}
