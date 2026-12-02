// An open tab moves onto a newer live version by itself (decisions/037).
// Class prevented: a team member working all day on a version that has since
// been replaced; a reload that throws away a half-typed form; a cache that
// keeps serving the old page turning "update" into an endless reload loop.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { isNewBuild, shouldReloadNow, readLiveBuild, CHECK_EVERY_MS } from "../src/lib/update.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (...p) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const appSource = text("src", "app.jsx");
const viteConfig = text("vite.config.js");
const vercel = JSON.parse(text("vercel.json"));

describe("telling that a newer version is live", () => {
  it("a different build id is newer; the same one, or nothing, is not", () => {
    expect(isNewBuild({ build: "b2" }, "b1")).toBe(true);
    expect(isNewBuild({ build: " b2 " }, "b2")).toBe(false);
    expect(isNewBuild({ build: "b1" }, "b1")).toBe(false);
    for (const odd of [null, undefined, {}, { build: "" }, { build: 7 }, "b2"]) expect(isNewBuild(odd, "b1")).toBe(false);
  });

  it("running locally ('dev') never asks for a reload", () => {
    expect(isNewBuild({ build: "b2" }, "dev")).toBe(false);
  });

  it("reads /version.json fresh every time, and treats any failure as no news", async () => {
    const calls = [];
    const fake = (body, ok = true) => async (url, opts) => { calls.push([url, opts]); return { ok, json: async () => body }; };
    // under test the build id is "dev", so even a different live id is "no news" here — the rule is tested above
    expect(await readLiveBuild(fake({ build: "b2" }))).toBe("");
    expect(calls[0][0]).toMatch(/^\/version\.json\?t=\d+$/);
    expect(calls[0][1]).toEqual({ cache: "no-store" });
    expect(await readLiveBuild(fake({}, false))).toBe("");
    expect(await readLiveBuild(async () => { throw new Error("offline"); })).toBe("");
    expect(await readLiveBuild(async () => ({ ok: true, json: async () => { throw new Error("not json"); } }))).toBe("");
    expect(await readLiveBuild(null)).toBe("");
  });

  it("checks every minute, and whenever the tab is looked at again", () => {
    expect(CHECK_EVERY_MS).toBe(60000);
    const update = text("src", "lib", "update.js");
    expect(update).toContain('window.addEventListener("focus", onLook);');
    expect(update).toContain('document.addEventListener("visibilitychange", onLook);');
  });
});

describe("when the open tab loads it", () => {
  const base = { ready: true, target: "b2", triedFor: "", movedSinceReady: false, onFormlessPage: false, justSignedIn: false };

  it("not while someone may be typing: staying on a page with a form waits", () => {
    expect(shouldReloadNow(base)).toBe(false);
  });

  it("at the next move to another page", () => {
    expect(shouldReloadNow({ ...base, movedSinceReady: true })).toBe(true);
  });

  it("straight away on a page with no form (Overview), and right after signing in", () => {
    expect(shouldReloadNow({ ...base, onFormlessPage: true })).toBe(true);
    expect(shouldReloadNow({ ...base, justSignedIn: true })).toBe(true);
  });

  it("never twice for the same version — no reload loop if a cache still serves the old page", () => {
    expect(shouldReloadNow({ ...base, movedSinceReady: true, triedFor: "b2" })).toBe(false);
    // a later version is tried once more
    expect(shouldReloadNow({ ...base, target: "b3", movedSinceReady: true, triedFor: "b2" })).toBe(true);
  });

  it("nothing without a newer version", () => {
    expect(shouldReloadNow({ ...base, ready: false, movedSinceReady: true })).toBe(false);
    expect(shouldReloadNow({ ...base, target: "", movedSinceReady: true })).toBe(false);
  });

  it("the shell wires it up: the move is judged by section and view, Overview counts as formless, sign-in counts", () => {
    expect(appSource).toContain("const newBuild = useNewBuild();");
    expect(appSource).toContain('movedSinceReady: routeWhenNoticed.current !== route.section + "/" + route.view,');
    expect(appSource).toContain('onFormlessPage: signedIn && route.section === "overview",');
    expect(appSource).toContain("justSignedIn: signedIn && !wasSignedIn.current,");
    expect(appSource).toContain("if (reload) { rememberTry(newBuild); window.location.reload(); }");
  });

  it("until then a line at the top says so, and offers it now", () => {
    expect(appSource).toContain("A newer version of the console is live.");
    expect(appSource).toContain("anything you are typing here is kept until then.");
    expect(appSource).toContain("<button onClick={loadNewBuild}");
  });
});

describe("how a build is labelled", () => {
  it("the id is the git commit Vercel builds from, written to /version.json and baked into the code", () => {
    expect(viteConfig).toContain("process.env.VERCEL_GIT_COMMIT_SHA");
    expect(viteConfig).toContain('fileName: "version.json"');
    expect(viteConfig).toContain("__BUILD_ID__: JSON.stringify(");
  });

  it("/version.json is never cached, so the open tab always sees the live one", () => {
    const rule = vercel.headers.find((h) => h.source === "/version.json");
    expect(rule.headers).toEqual([{ key: "Cache-Control", value: "no-store" }]);
    // it comes before the catch-all rule
    expect(vercel.headers.indexOf(rule)).toBeLessThan(vercel.headers.findIndex((h) => h.source === "/(.*)"));
  });
});
