import { build, context } from "esbuild";
import { promises as fs } from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcDir = path.join(root, "src");
const distDir = path.join(root, "dist");

const backgroundEntryPoint = path.join(srcDir, "background", "background.ts");
const popupEntryPoint = path.join(srcDir, "popup", "popup.ts");
const contentEntryPoint = path.join(srcDir, "content", "content.ts");

const staticFiles = [
  { from: path.join(srcDir, "popup", "popup.html"), to: path.join(distDir, "popup", "popup.html") },
  { from: path.join(srcDir, "popup", "popup.css"), to: path.join(distDir, "popup", "popup.css") },
  { from: path.join(root, "manifest.json"), to: path.join(distDir, "manifest.json") }
];

const ensureDir = async (dir) => {
  await fs.mkdir(dir, { recursive: true });
};

const copyFile = async (from, to) => {
  await ensureDir(path.dirname(to));
  await fs.copyFile(from, to);
};

const copyStatic = async () => {
  await Promise.all(staticFiles.map(({ from, to }) => copyFile(from, to)));
};

const runBuild = async (watch = false) => {
  await ensureDir(distDir);
  await copyStatic();

  const moduleOptions = {
    entryPoints: [backgroundEntryPoint, popupEntryPoint],
    outdir: distDir,
    bundle: true,
    format: "esm",
    target: ["es2020"],
    platform: "browser",
    sourcemap: true,
    logLevel: "info",
    outbase: srcDir,
  };

  const contentOptions = {
    entryPoints: [contentEntryPoint],
    outdir: distDir,
    bundle: true,
    format: "iife",
    target: ["es2020"],
    platform: "browser",
    sourcemap: true,
    logLevel: "info",
    outbase: srcDir,
  };

  if (watch) {
    const ctx = await context({ ...moduleOptions });
    await ctx.watch();
    const ctxContent = await context({ ...contentOptions });
    await ctxContent.watch();
    console.log("Watching for changes...");
  } else {
    await build(moduleOptions);
    await build(contentOptions);
  }
};

const args = process.argv.slice(2);
const watch = args.includes("--watch");

runBuild(watch).catch((error) => {
  console.error(error);
  process.exit(1);
});
