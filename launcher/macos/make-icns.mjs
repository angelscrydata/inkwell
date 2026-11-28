import fs from "node:fs";
import path from "node:path";

const [iconsetDir, outputPath] = process.argv.slice(2);

if (!iconsetDir || !outputPath) {
  throw new Error("Usage: node make-icns.mjs ICONSET_DIR OUTPUT.icns");
}

const iconFiles = [
  ["icp4", "icon_16x16.png"],
  ["icp5", "icon_32x32.png"],
  ["icp6", "icon_32x32@2x.png"],
  ["ic07", "icon_128x128.png"],
  ["ic08", "icon_256x256.png"],
  ["ic09", "icon_512x512.png"],
  ["ic10", "icon_512x512@2x.png"],
];

const entries = iconFiles.map(([type, filename]) => {
  const png = fs.readFileSync(path.join(iconsetDir, filename));
  const header = Buffer.alloc(8);
  header.write(type, 0, "ascii");
  header.writeUInt32BE(png.length + header.length, 4);
  return Buffer.concat([header, png]);
});

const header = Buffer.alloc(8);
header.write("icns", 0, "ascii");
header.writeUInt32BE(8 + entries.reduce((total, entry) => total + entry.length, 0), 4);
fs.writeFileSync(outputPath, Buffer.concat([header, ...entries]));
