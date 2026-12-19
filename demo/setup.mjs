// node demo/setup.mjs
// Takes the wallet engine out of the official Zingo PC release for this system, so that Rust is not needed.
// Nothing is installed: the files go into this folder.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  createReadStream,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CACHE = join(ROOT, "demo", "cache");
const RELEASE = "https://github.com/zingolabs/zingo-pc/releases/download/zingo-pc-3.1.1-210/Zingo.PC-3.1.1-210-";
/** System: [end of the file name, its SHA-256]. */
const ARCHIVES = {
  "win32-x64": ["x64.zip", "53f6405afa4edb3824f54deb08df4299217e71b9b639af9e14811fe270addcc1"],
  "win32-arm64": ["arm64.zip", "b310145ea220083f8c3c74290c52bdacb4e21fd50cf25c86285c2d80b0acf1fb"],
  "darwin-x64": ["x64.dmg", "51ed5ddeb751b52ae37c38a063ad76113db1c943b7f10390e85d86e23bca709e"],
  "darwin-arm64": ["arm64.dmg", "0b08d708f44744422b3c4dfa57ed1530d51c6db442890f17c3e6e0b975b7a151"],
  "linux-x64": ["x86_64.AppImage", "03744ad20e905d0837c84f5a6ffc11b20f773031f730d84d097c68ecd3f65b5b"],
  "linux-arm64": ["arm64.AppImage", "3c1411a0954e6ea6b40f9a26c7c64aa4fcf5b2348d653cb706c3fca5f680c418"],
};
const ENGINE = "app.asar.unpacked/build/native.node";

const stop = (text) => {
  console.error(text);
  process.exit(1);
};
const run = (command, args, cwd = CACHE) => {
  const { status, error } = spawnSync(command, args, { cwd, stdio: ["ignore", "ignore", "inherit"] });
  if (status !== 0) stop(`This did not work: ${command} ${args.join(" ")}${error ? ` (${error.message})` : ""}`);
};
const sha256 = async (file) => {
  const hash = createHash("sha256");
  for await (const part of createReadStream(file)) hash.update(part);
  return hash.digest("hex");
};
const take = (from, to) => {
  mkdirSync(dirname(join(ROOT, to)), { recursive: true });
  copyFileSync(from, join(ROOT, to));
  chmodSync(join(ROOT, to), 0o755);
};

const system = `${process.platform}-${process.arch}`;
if (!ARCHIVES[system])
  stop(`There is no ready engine for ${system}. Install Rust and run: npx --yes yarn@1.22.22 neon`);
if (!existsSync(join(ROOT, "node_modules", "electron"))) stop("First run: npx --yes yarn@1.22.22 setup");

const [name, expected] = ARCHIVES[system];
const archive = join(CACHE, name);
mkdirSync(CACHE, { recursive: true });
if (!existsSync(archive)) {
  console.log("Downloading the official Zingo PC 3.1.1 (200 to 300 MB)...");
  const response = await fetch(RELEASE + name);
  if (!response.ok) stop(`GitHub answered ${response.status}. Try again.`);
  writeFileSync(`${archive}.part`, Buffer.from(await response.arrayBuffer()));
  renameSync(`${archive}.part`, archive);
}
if ((await sha256(archive)) !== expected)
  stop(`${archive} is damaged or not the expected release. Delete it and try again.`);

if (process.platform === "win32") {
  const libraries = process.arch === "x64" ? ["vcruntime140.dll", "vcruntime140_1.dll"] : ["vcruntime140.dll"];
  // The tar of Windows 10 and later reads zip files; the one that Git brings does not.
  const tar = join(process.env.SystemRoot, "System32", "tar.exe");
  run(tar, ["-xf", archive, `resources/${ENGINE}`, "resources/nym-proxy.exe", ...libraries]);
  take(join(CACHE, "resources", ENGINE), "src/native.node");
  take(join(CACHE, "resources", "nym-proxy.exe"), "resources/nym-proxy.exe");
  for (const library of libraries) take(join(CACHE, library), `src/${library}`);
} else if (process.platform === "darwin") {
  const disk = join(CACHE, "disk");
  mkdirSync(disk, { recursive: true });
  run("hdiutil", ["attach", "-readonly", "-nobrowse", "-mountpoint", disk, archive]);
  try {
    const resources = join(disk, "Zingo PC.app", "Contents", "Resources");
    take(join(resources, ENGINE), "src/native.node");
    take(join(resources, "nym-proxy"), "resources/nym-proxy");
  } finally {
    run("hdiutil", ["detach", disk]);
  }
} else {
  chmodSync(archive, 0o755);
  const unpacked = join(CACHE, "squashfs-root");
  rmSync(unpacked, { recursive: true, force: true });
  for (const file of [ENGINE, "nym-proxy"]) run(archive, ["--appimage-extract", `resources/${file}`]);
  take(join(unpacked, "resources", ENGINE), "src/native.node");
  take(join(unpacked, "resources", "nym-proxy"), "resources/nym-proxy");
}

// A placeholder that the swap screens import. Git ignores the file, and Zingo's own tests fail without it.
run(process.execPath, [join("scripts", "generate-swapkit-secrets.js")], ROOT);
console.log("Ready. Now run: node demo/run.mjs");
