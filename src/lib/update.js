// A console left open in a browser keeps running the version it was opened
// with. This notices when a newer version has been put live and moves the open
// tab onto it by itself (decisions/037) — at a moment when nothing typed can be
// lost: the next time the page changes, or straight away on a page with no form.
//
// How it knows: every build carries an id (the git commit it was built from),
// baked into the code and also written to /version.json beside it. The open
// tab reads /version.json now and then; a different id means a newer build is live.
import { useEffect, useState } from "react";

// Set at build time by vite.config.js. "dev" when running locally.
// eslint-disable-next-line no-undef
export const BUILD_ID = typeof __BUILD_ID__ === "string" ? __BUILD_ID__ : "dev";

export const CHECK_EVERY_MS = 60 * 1000;
const TRIED_KEY = "das-console:reloaded-for";

// A newer build is live when /version.json names a build, and it is not this one.
export function isNewBuild(remote, local = BUILD_ID) {
  const id = remote && typeof remote.build === "string" ? remote.build.trim() : "";
  return local !== "dev" && id !== "" && id !== local;
}

// Whether to load the new version now. Never twice for the same build: if a
// reload did not bring it (a cache still serving the old page), the tab stops
// trying and the notice offers it instead, rather than reloading in a loop.
export function shouldReloadNow({ ready, target, movedSinceReady, onFormlessPage, justSignedIn, triedFor }) {
  if (!ready || !target) return false;
  if (triedFor === target) return false;
  return Boolean(movedSinceReady || onFormlessPage || justSignedIn);
}

export function rememberTry(target) {
  try { window.sessionStorage.setItem(TRIED_KEY, target); } catch (e) { /* private mode: at worst one extra try */ }
}
export function triedFor() {
  try { return window.sessionStorage.getItem(TRIED_KEY) || ""; } catch (e) { return ""; }
}

// Reads /version.json once. Anything unexpected — offline, a 404 while running
// locally, a half-deployed site — is "no news", never an error on screen.
export async function readLiveBuild(fetchImpl = typeof fetch === "function" ? fetch : null) {
  if (!fetchImpl) return "";
  try {
    const res = await fetchImpl(`/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return "";
    const body = await res.json();
    return isNewBuild(body) ? body.build.trim() : "";
  } catch (e) {
    return "";
  }
}

// The id of a newer live build, or "" while this tab is current. Checks every
// minute, and whenever the tab is looked at again.
export function useNewBuild() {
  const [target, setTarget] = useState("");
  useEffect(() => {
    if (BUILD_ID === "dev" || typeof window === "undefined") return undefined;
    let stopped = false;
    const check = async () => {
      const id = await readLiveBuild();
      if (!stopped && id) setTarget(id);
    };
    const onLook = () => { if (document.visibilityState === "visible") check(); };
    check();
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    window.addEventListener("focus", onLook);
    document.addEventListener("visibilitychange", onLook);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onLook);
      document.removeEventListener("visibilitychange", onLook);
    };
  }, []);
  return target;
}
