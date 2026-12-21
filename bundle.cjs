const fs = require("fs"),
  path = require("path");
const dest = process.argv[2];
require("esbuild").buildSync({
  entryPoints: ["editor.js"],
  bundle: true,
  minify: true,
  target: "safari16",
  outfile: path.join(dest, "app.js"),
});
for (const pkg of Object.keys(require("./package-lock.json").packages)) {
  if (!pkg || !fs.existsSync(pkg)) continue;
  const license = fs
    .readdirSync(pkg)
    .find((f) => /^license(\.md|\.txt)?$/i.test(f));
  if (license) {
    const out = path.join(dest, "licenses", pkg.slice(13));
    fs.mkdirSync(out, { recursive: true });
    fs.copyFileSync(path.join(pkg, license), path.join(out, license));
  }
}
fs.mkdirSync(path.join(dest, "licenses"), { recursive: true });
fs.copyFileSync(
  "THIRD_PARTY.txt",
  path.join(dest, "licenses", "THIRD_PARTY.txt"),
);
