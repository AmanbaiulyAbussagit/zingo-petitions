// node demo/run.mjs      starts the wallet from source
// Stops when you press Ctrl+C or close the wallet window.
//
// - the page is served to this computer only (127.0.0.1), so Windows Firewall does not ask anything;
// - settings and wallets live in demo/data, never in an installed Zingo PC.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const app = resolve(fileURLToPath(new URL("..", import.meta.url)));
const profile = process.env.ZINGO_PROFILE ?? "data"; // ZINGO_PROFILE=data2 starts with other wallets
const url = "http://127.0.0.1:3000";

if (!existsSync(join(app, "node_modules")) || !existsSync(join(app, "src", "native.node"))) {
  console.error("The wallet is not set up yet. Run: npx --yes yarn@1.22.22 setup, then: node demo/setup.mjs");
  process.exit(1);
}
const env = { ...process.env, HOST: "127.0.0.1", PORT: "3000", BROWSER: "none", ELECTRON_ENABLE_LOGGING: "1" };
// Set by VS Code terminals; it would make Electron behave like plain Node and show no window.
delete env.ELECTRON_RUN_AS_NODE;
env.ZINGO_DEV_DIR = join(app, "demo", profile);
mkdirSync(env.ZINGO_DEV_DIR, { recursive: true });

const up = async () => (await fetch(url).catch(() => null))?.ok ?? false;
let page;
if (await up()) {
  console.log("The page is already being served, using it.");
} else {
  for (const script of ["generate-swapkit-secrets.js", "stage-ses.js"])
    spawnSync(process.execPath, [join("scripts", script)], { cwd: app, env, stdio: "inherit" });
  page = spawn(process.execPath, [join("scripts", "start.js")], {
    cwd: app,
    env,
    stdio: ["ignore", "inherit", "inherit"],
  });
  page.on("exit", (code) => process.exit(code ?? 1));
  console.log("Building the page, the first time takes about a minute...");
  while (!(await up())) await new Promise((done) => setTimeout(done, 1000));
}

// require("electron") gives the path of the program and downloads it the first time.
const electron = createRequire(join(app, "package.json"))("electron");
const wallet = spawn(electron, ["."], { cwd: app, env, stdio: "inherit" });
const stop = () => {
  wallet.kill();
  page?.kill();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
wallet.on("exit", (code) => {
  page?.removeAllListeners("exit");
  page?.kill();
  process.exit(code ?? 0);
});
