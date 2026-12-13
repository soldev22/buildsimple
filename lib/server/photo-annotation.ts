import sharp from "sharp";
import type { PhotoMeasurementEvidence } from "@/lib/project-pricing";

export async function annotateReportImage(
  image: Uint8Array,
  evidence: PhotoMeasurementEvidence | undefined,
) {
  if (!evidence?.annotations || !evidence.referenceMm) {
    return image;
  }
  const metadata = await sharp(image).metadata();
  if (!metadata.width || !metadata.height) {
    return image;
  }
  const { annotations } = evidence;
  const scaleX = metadata.width / annotations.width;
  const scaleY = metadata.height / annotations.height;
  const lineLength = (line: typeof annotations.calibration) =>
    Math.hypot(line.end.x - line.start.x, line.end.y - line.start.y);
  const referencePixels = lineLength(annotations.calibration);
  if (referencePixels <= 0) {
    return image;
  }
  const millimetresPerPixel = evidence.referenceMm / referencePixels;
  const strokeWidth = Math.max(metadata.width / 280, 4);
  const lines = [
    {
      ...annotations.calibration,
      color: "#facc15",
      label: `${Math.round(evidence.referenceMm)} mm reference`,
    },
    ...annotations.measurements.map((line) => ({
      ...line,
      color: "#38bdf8",
      label: `${Math.round(lineLength(line) * millimetresPerPixel)} mm`,
    })),
  ];
  const overlay = `<svg width="${metadata.width}" height="${metadata.height}" xmlns="http://www.w3.org/2000/svg">
    ${lines
      .map((line) => {
        const x1 = line.start.x * scaleX;
        const y1 = line.start.y * scaleY;
        const x2 = line.end.x * scaleX;
        const y2 = line.end.y * scaleY;
        const labelX = (x1 + x2) / 2;
        const labelY = (y1 + y2) / 2 - strokeWidth * 3;
        return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${line.color}" stroke-width="${strokeWidth}" stroke-linecap="round"/>
          <text x="${labelX}" y="${labelY}" text-anchor="middle" font-family="Arial" font-size="${strokeWidth * 4}" font-weight="700" fill="white" stroke="#0f172a" stroke-width="${strokeWidth / 2}" paint-order="stroke">${line.label}</text>`;
      })
      .join("")}
  </svg>`;
  return sharp(image)
    .composite([{ input: Buffer.from(overlay) }])
    .jpeg({ quality: 88 })
    .toBuffer();
}
