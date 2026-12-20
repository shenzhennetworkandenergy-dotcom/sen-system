import "server-only";
import sharp from "sharp";

export async function prepareWebsiteImage(file: File, ratio: "wide" | "globe" | "logo" | "square" | "source") {
  if (file.size > 4_000_000) throw new Error("The file exceeds 4 MB.");
  const source = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 24_000_000 });
  const { format, width, height } = await source.metadata();
  if (!width || !height || !format || !["jpeg", "png", "webp"].includes(format)) {
    throw new Error("Use a readable JPG, PNG or WebP.");
  }
  if (ratio === "globe" && Math.abs(width / height - 2) > 0.12) {
    throw new Error("Upload a 2:1 world map, such as 2048 × 1024 pixels.");
  }
  const [w, h] = ratio === "source" ? [2000, 1300] : ratio === "wide" ? [1920, 1080] : ratio === "globe" ? [2048, 1024] : ratio === "logo" ? [500, 250] : [600, 600];
  const canvas = await source.rotate().resize(w, h, {
    fit: ratio === "logo" || ratio === "source" ? "inside" : ratio === "globe" ? "fill" : "cover",
    withoutEnlargement: true,
  }).webp({ quality: 96 }).toBuffer();
  for (const quality of [90, 80, 70, 55, 40]) {
    const image = await sharp(canvas).webp({ quality }).toBuffer();
    if (image.length <= 300_000) return image;
  }
  throw new Error("The image could not be compressed to 300 KB.");
}
