/**
 * scripts/vercel-build.mjs
 *
 * Vercel's build step. Ships the Convex backend and the frontend together, so
 * a merged change can't reach users with its server functions still missing
 * — the "Could not find public function" failure when only the frontend
 * deployed.
 *
 * Only production builds touch Convex. Preview builds run for every pushed
 * branch, and deploying from them would put unreviewed backend code on the
 * live database. Previews build the frontend alone against the existing
 * VITE_CONVEX_URL.
 */
import { execSync } from "node:child_process";

const run = (cmd) => execSync(cmd, { stdio: "inherit" });

if (process.env.VERCEL_ENV === "production") {
  if (process.env.CONVEX_DEPLOY_KEY) {
    run('npx convex deploy --cmd "npm run build" --cmd-url-env-var-name VITE_CONVEX_URL');
  } else {
    // The production backend may be deployed separately (for example from an
    // administrator's verified CLI session). In that case Vercel must still
    // publish the matching frontend instead of failing the entire release.
    process.env.VITE_CONVEX_URL = "https://precious-cheetah-613.convex.cloud";
    process.env.VITE_CONVEX_SITE_URL = "https://precious-cheetah-613.convex.site";
    console.warn("CONVEX_DEPLOY_KEY is not set; building the frontend against the verified production Convex deployment.");
    run("npm run build");
  }
} else {
  run("npm run build");
}
