const fs = require("node:fs");
const path = require("node:path");
const { build } = require("vite");

const projectRoot = path.resolve(__dirname, "..");
const clientRoot = path.join(projectRoot, "client");
const buildOutput = path.join(clientRoot, "dist");

async function publish() {
  process.env.VITE_GITHUB_PAGES = "true";
  await build({
    root: clientRoot,
    configFile: path.join(clientRoot, "vite.config.js"),
  });

  for (const entry of fs.readdirSync(buildOutput, { withFileTypes: true })) {
    const source = path.join(buildOutput, entry.name);
    const destination = entry.name === "assets"
      ? path.join(projectRoot, "assets")
      : path.join(projectRoot, entry.name);
    if (entry.name === "index.html") {
      const html = fs.readFileSync(source, "utf8").replace(/\r\n?/g, "\n");
      fs.writeFileSync(destination, html);
    } else {
      fs.cpSync(source, destination, { recursive: true });
    }
  }

  console.log("GitHub Pages files are ready in the repository root.");
}

publish().catch((error) => {
  console.error(`GitHub Pages build failed: ${error.message}`);
  process.exitCode = 1;
});
