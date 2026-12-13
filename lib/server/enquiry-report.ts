import {
  PDFDocument,
  StandardFonts,
  type PDFFont,
  type PDFPage,
  rgb,
} from "pdf-lib";
import {
  calculateMidpointEstimate,
  type CostEstimate,
} from "@/lib/cost-estimate";
import {
  fixtureSummary,
  spaceMetrics,
  type ProjectSpace,
} from "@/lib/project-spaces";

type ReportPhoto = {
  originalName: string;
  description: string;
  observation: string;
  imageBytes: Uint8Array;
};

type ReportEnquiry = {
  projectType: string;
  budget: string;
  timeline: string;
  propertyAge: string;
  buildType: string;
  location: string;
  requirements: string;
  contact: string;
  phone: string;
  addressLine: string;
  townOrCity: string;
  postcode: string;
  projectFloorAreaM2: number | null;
  projectSpaces: ProjectSpace[];
  additionalInformation: string;
  imageDecision: "none" | "included";
  followUpAnswers: { question: string; answer: string }[];
  assessment: {
    summary: string;
    feasibility: string;
    risks: string[];
    recommendations: string[];
    estimate: CostEstimate | null;
    evidenceCheck: string[];
    estimateNotice: {
      reason: string;
      nextSteps: string[];
    } | null;
  };
  photos: ReportPhoto[];
};

const pageWidth = 595;
const pageHeight = 842;
const margin = 52;
const contentWidth = pageWidth - margin * 2;

function pdfText(value: string) {
  return value.replace(
    /[^\u0009\u000A\u000D\u0020-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022]/g,
    "?",
  );
}

function pounds(value: number) {
  return `GBP ${Math.round(value).toLocaleString("en-GB")}`;
}

function wrapText(text: string, font: PDFFont, size: number, width: number) {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    let line = "";

    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        line = candidate;
      } else {
        if (line) {
          lines.push(line);
        }
        line = word;
      }
    }

    lines.push(line || " ");
  }

  return lines;
}

export async function createEnquiryReport(enquiry: ReportEnquiry) {
  const document = await PDFDocument.create();
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const generatedAt = new Date().toLocaleString("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/London",
  });
  const colors = {
    navy: rgb(0.035, 0.102, 0.22),
    blue: rgb(0.067, 0.31, 0.75),
    paleBlue: rgb(0.93, 0.96, 1),
    slate: rgb(0.25, 0.31, 0.4),
    muted: rgb(0.42, 0.47, 0.55),
    border: rgb(0.84, 0.87, 0.92),
    surface: rgb(0.97, 0.98, 0.99),
    white: rgb(1, 1, 1),
    risk: rgb(0.72, 0.15, 0.15),
    riskSurface: rgb(1, 0.95, 0.95),
    success: rgb(0.04, 0.48, 0.31),
    successSurface: rgb(0.93, 0.98, 0.95),
  };
  let page!: PDFPage;
  let y = 0;
  const footerTop = 55;

  function addPage() {
    page = document.addPage([pageWidth, pageHeight]);
    page.drawRectangle({
      color: colors.navy,
      height: 54,
      width: pageWidth,
      x: 0,
      y: pageHeight - 54,
    });
    page.drawRectangle({
      color: colors.blue,
      height: 28,
      width: 28,
      x: margin,
      y: pageHeight - 41,
    });
    page.drawText("B", {
      color: colors.white,
      font: bold,
      size: 15,
      x: margin + 8.5,
      y: pageHeight - 34,
    });
    page.drawText("BuildSimple", {
      color: colors.white,
      font: bold,
      size: 14,
      x: margin + 38,
      y: pageHeight - 34,
    });
    page.drawText("CONFIRMED PROJECT ENQUIRY", {
      color: rgb(0.75, 0.84, 0.97),
      font: bold,
      size: 7.5,
      x: pageWidth - margin - 135,
      y: pageHeight - 32,
    });
    y = pageHeight - 82;
  }

  function ensureSpace(height: number) {
    if (y - height < footerTop + 18) {
      addPage();
    }
  }

  function drawLines(
    lines: string[],
    options: {
      color: ReturnType<typeof rgb>;
      font: PDFFont;
      lineHeight: number;
      size: number;
      x: number;
      y: number;
    },
  ) {
    let lineY = options.y;
    for (const line of lines) {
      page.drawText(line, {
        color: options.color,
        font: options.font,
        size: options.size,
        x: options.x,
        y: lineY,
      });
      lineY -= options.lineHeight;
    }
  }

  function heading(value: string, eyebrow?: string) {
    ensureSpace(58);
    y -= 10;
    page.drawRectangle({
      color: colors.paleBlue,
      height: 38,
      width: contentWidth,
      x: margin,
      y: y - 18,
    });
    page.drawRectangle({
      color: colors.navy,
      height: 38,
      width: 8,
      x: margin,
      y: y - 18,
    });
    if (eyebrow) {
      page.drawText(pdfText(eyebrow.toUpperCase()), {
        color: colors.muted,
        font: bold,
        size: 7,
        x: margin + 20,
        y: y + 8,
      });
    }
    page.drawText(pdfText(value.toUpperCase()), {
      color: colors.navy,
      font: bold,
      size: 10,
      x: margin + 20,
      y: eyebrow ? y - 4 : y + 1,
    });
    page.drawLine({
      color: colors.navy,
      end: { x: pageWidth - margin, y: y - 12 },
      start: { x: margin + 20, y: y - 12 },
      thickness: 1.8,
    });
    y -= 32;
  }

  function sectionHeading(value: string, eyebrow: string) {
    addPage();
    heading(value, eyebrow);
  }

  function metricPair(
    left: { label: string; value: string },
    right: { label: string; value: string },
  ) {
    const gap = 12;
    const cardWidth = (contentWidth - gap) / 2;
    const items = [left, right].map((item) => ({
      ...item,
      lines: wrapText(pdfText(item.value), regular, 10.5, cardWidth - 24),
    }));
    const cardHeight = Math.max(
      60,
      ...items.map((item) => 35 + item.lines.length * 14),
    );
    ensureSpace(cardHeight + 12);
    const top = y;

    items.forEach((item, index) => {
      const x = margin + index * (cardWidth + gap);
      page.drawRectangle({
        borderColor: colors.border,
        borderWidth: 0.7,
        color: colors.surface,
        height: cardHeight,
        width: cardWidth,
        x,
        y: top - cardHeight,
      });
      page.drawText(pdfText(item.label.toUpperCase()), {
        color: colors.blue,
        font: bold,
        size: 7,
        x: x + 12,
        y: top - 18,
      });
      drawLines(item.lines, {
        color: colors.navy,
        font: bold,
        lineHeight: 14,
        size: 10.5,
        x: x + 12,
        y: top - 38,
      });
    });
    y -= cardHeight + 12;
  }

  function summaryTable(
    items: { label: string; value: string }[],
  ) {
    const columnWidth = contentWidth / items.length;
    const height = 58;
    ensureSpace(height + 12);
    const top = y;
    items.forEach((item, index) => {
      const x = margin + index * columnWidth;
      page.drawRectangle({
        borderColor: colors.border,
        borderWidth: 0.7,
        color: index % 2 === 0 ? colors.surface : colors.paleBlue,
        height,
        width: columnWidth,
        x,
        y: top - height,
      });
      page.drawText(pdfText(item.label.toUpperCase()), {
        color: colors.blue,
        font: bold,
        size: 5.5,
        x: x + 7,
        y: top - 17,
      });
      const valueLines = wrapText(
        pdfText(item.value),
        bold,
        8,
        columnWidth - 14,
      ).slice(0, 2);
      drawLines(valueLines, {
        color: colors.navy,
        font: bold,
        lineHeight: 11,
        size: 8,
        x: x + 7,
        y: top - 36,
      });
    });
    y -= height + 12;
  }

  function workPackageTable(
    items: { category: string; description: string; amount: number }[],
  ) {
    const categoryWidth = 130;
    const amountWidth = 82;
    const descriptionWidth = contentWidth - categoryWidth - amountWidth;
    for (const item of items) {
      const descriptionLines = wrapText(
        pdfText(item.description),
        regular,
        8,
        descriptionWidth - 14,
      );
      const rowHeight = Math.max(30, 14 + descriptionLines.length * 10);
      ensureSpace(rowHeight);
      const top = y;
      const columns = [
        { x: margin, width: categoryWidth },
        { x: margin + categoryWidth, width: descriptionWidth },
        {
          x: margin + categoryWidth + descriptionWidth,
          width: amountWidth,
        },
      ];
      columns.forEach((column) =>
        page.drawRectangle({
          borderColor: colors.border,
          borderWidth: 0.7,
          color: colors.white,
          height: rowHeight,
          width: column.width,
          x: column.x,
          y: top - rowHeight,
        }),
      );
      page.drawText(pdfText(item.category), {
        color: colors.navy,
        font: bold,
        size: 8,
        x: margin + 7,
        y: top - 18,
      });
      drawLines(descriptionLines, {
        color: colors.slate,
        font: regular,
        lineHeight: 10,
        size: 8,
        x: margin + categoryWidth + 7,
        y: top - 18,
      });
      page.drawText(pounds(item.amount), {
        color: colors.navy,
        font: bold,
        size: 8,
        x: pageWidth - margin - amountWidth + 7,
        y: top - 18,
      });
      y -= rowHeight;
    }
    y -= 12;
  }

  function card(
    label: string,
    value: string,
    options: {
      accent?: ReturnType<typeof rgb>;
      background?: ReturnType<typeof rgb>;
      valueFont?: PDFFont;
      valueSize?: number;
    } = {},
  ) {
    const valueFont = options.valueFont ?? regular;
    const valueSize = options.valueSize ?? 10;
    const lines = wrapText(
      pdfText(value),
      valueFont,
      valueSize,
      contentWidth - 36,
    );
    const height = 40 + lines.length * (valueSize * 1.45);
    ensureSpace(height + 12);
    const top = y;
    page.drawRectangle({
      borderColor: colors.border,
      borderWidth: 0.7,
      color: options.background ?? colors.surface,
      height,
      width: contentWidth,
      x: margin,
      y: top - height,
    });
    page.drawRectangle({
      color: options.accent ?? colors.blue,
      height,
      width: 4,
      x: margin,
      y: top - height,
    });
    page.drawText(pdfText(label.toUpperCase()), {
      color: options.accent ?? colors.blue,
      font: bold,
      size: 7,
      x: margin + 18,
      y: top - 18,
    });
    drawLines(lines, {
      color: colors.slate,
      font: valueFont,
      lineHeight: valueSize * 1.45,
      size: valueSize,
      x: margin + 18,
      y: top - 38,
    });
    y -= height + 12;
  }

  function numberedList(
    items: string[],
    tone: "risk" | "success",
  ) {
    const accent = tone === "risk" ? colors.risk : colors.success;
    const background =
      tone === "risk" ? colors.riskSurface : colors.successSurface;
    items.forEach((item, index) => {
      card(`${String(index + 1).padStart(2, "0")}`, item, {
        accent,
        background,
      });
    });
  }

  async function reportPhoto(photo: ReportPhoto, index: number) {
    const image = await document.embedJpg(photo.imageBytes);
    const scale = Math.min(
      contentWidth / image.width,
      310 / image.height,
      1,
    );
    const imageWidth = image.width * scale;
    const imageHeight = image.height * scale;
    const frameHeight = imageHeight + 24;
    ensureSpace(frameHeight + 62);
    const top = y;
    page.drawRectangle({
      borderColor: colors.border,
      borderWidth: 0.7,
      color: colors.surface,
      height: frameHeight,
      width: contentWidth,
      x: margin,
      y: top - frameHeight,
    });
    page.drawImage(image, {
      height: imageHeight,
      width: imageWidth,
      x: margin + (contentWidth - imageWidth) / 2,
      y: top - imageHeight - 12,
    });
    page.drawRectangle({
      color: colors.navy,
      height: 22,
      width: 82,
      x: margin + 12,
      y: top - 34,
    });
    page.drawText(`PHOTO ${String(index + 1).padStart(2, "0")}`, {
      color: colors.white,
      font: bold,
      size: 7,
      x: margin + 24,
      y: top - 26,
    });
    y -= frameHeight + 10;
    card(
      photo.originalName,
      `Client description\n${photo.description}\n\nBuildSimple observation\n${photo.observation}`,
    );
  }

  addPage();
  const heroTitle = wrapText(
    pdfText(`${enquiry.projectType} in ${enquiry.location}`),
    bold,
    19,
    contentWidth - 36,
  );
  const heroHeight = 88 + heroTitle.length * 24;
  page.drawRectangle({
    color: colors.paleBlue,
    height: heroHeight,
    width: contentWidth,
    x: margin,
    y: y - heroHeight,
  });
  page.drawText("PROJECT ENQUIRY REPORT", {
    color: colors.blue,
    font: bold,
    size: 8,
    x: margin + 18,
    y: y - 24,
  });
  drawLines(heroTitle, {
    color: colors.navy,
    font: bold,
    lineHeight: 24,
    size: 19,
    x: margin + 18,
    y: y - 54,
  });
  page.drawText(`Prepared ${generatedAt}`, {
    color: colors.muted,
    font: regular,
    size: 8,
    x: margin + 18,
    y: y - heroHeight + 18,
  });
  y -= heroHeight + 18;

  if (enquiry.projectFloorAreaM2 !== null) {
    const estimatedCostPerM2 = enquiry.assessment.estimate
      ? calculateMidpointEstimate(enquiry.assessment.estimate).total /
        enquiry.projectFloorAreaM2
      : null;
    metricPair(
      {
        label: "Total project floor area",
        value: `${enquiry.projectFloorAreaM2.toLocaleString("en-GB", {
          maximumFractionDigits: 1,
        })} m²`,
      },
      {
        label: "Estimated cost per m²",
        value:
          estimatedCostPerM2 === null
            ? "Unavailable until estimated"
            : pounds(estimatedCostPerM2),
      },
    );
  }

  card("Executive summary", enquiry.assessment.summary, {
    accent: colors.navy,
    background: colors.paleBlue,
    valueFont: bold,
    valueSize: 11,
  });

  sectionHeading("Applicant details", "01 / Applicant");
  card("Applicant name", enquiry.contact);
  metricPair(
    { label: "Phone", value: enquiry.phone },
    { label: "Email", value: enquiry.contact.match(/<([^>]+)>/)?.[1] ?? "Private account" },
  );
  card("Applicant address", `${enquiry.addressLine}\n${enquiry.townOrCity}\n${enquiry.postcode}`);

  sectionHeading("Project overview", "02 / Brief");
  metricPair(
    { label: "Project type", value: enquiry.projectType },
    { label: "Budget", value: enquiry.budget },
  );
  metricPair(
    { label: "Timeline", value: enquiry.timeline },
    { label: "Location", value: enquiry.location },
  );
  metricPair(
    { label: "Property age", value: enquiry.propertyAge },
    { label: "Main construction", value: enquiry.buildType },
  );
  card("Requirements", enquiry.requirements);
  if (enquiry.projectSpaces.length > 0) {
    heading("Spaces and fixtures");
    const metres = (value: number) =>
      value.toLocaleString("en-GB", { maximumFractionDigits: 2 });
    for (const space of enquiry.projectSpaces) {
      const metrics = spaceMetrics(space);
      summaryTable([
        { label: "Space", value: space.name },
        {
          label: "L × W × H",
          value: `${metres(space.lengthM)} × ${metres(space.widthM)} × ${metres(space.heightM)} m`,
        },
        { label: "Floor area", value: `${metres(metrics.floorAreaM2)} m²` },
        { label: "Wall area (gross)", value: `${metres(metrics.wallAreaM2)} m²` },
        { label: "Volume", value: `${metres(metrics.volumeM3)} m³` },
      ]);
      const fixtures = fixtureSummary(space.fixtures);
      card(
        `${space.name} fixtures`,
        fixtures.length > 0 ? fixtures.join("  •  ") : "None recorded",
      );
    }
  }
  card(
    "Project location map",
    `Open in Google Maps: https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(enquiry.location)}`,
  );

  sectionHeading("Clarification details", "03 / Discovery");
  if (enquiry.followUpAnswers.length === 0) {
    card("Review status", "Nothing provided");
  } else {
    enquiry.followUpAnswers.forEach(({ question, answer }, index) => {
      card(`Question ${index + 1}: ${question}`, answer);
    });
  }

  sectionHeading("Additional information", "04 / Client notes");
  card(
    "Additional project context",
    enquiry.additionalInformation || "Nothing provided",
  );

  sectionHeading("Project images", "05 / Visual review");
  if (enquiry.photos.length > 0) {
    for (const [index, photo] of enquiry.photos.entries()) {
      await reportPhoto(photo, index);
    }
  } else {
    card("Images", "Nothing provided");
  }

  sectionHeading("BuildSimple assessment", "06 / Executive review");
  card("Feasibility", enquiry.assessment.feasibility);

  if (enquiry.assessment.estimate) {
    const estimate = enquiry.assessment.estimate;
    const midpoint = calculateMidpointEstimate(estimate);
    sectionHeading("Initial project estimate", "07 / Cost plan");
    if (enquiry.assessment.evidenceCheck.length > 0) {
      card(
        "Evidence check before the estimate",
        enquiry.assessment.evidenceCheck.join("\n"),
      );
    }
    sectionHeading("Estimate basis", "07 / Cost plan");
    card(
      "Estimate basis",
      estimate.basis,
      { background: colors.paleBlue },
    );
    heading("Work package cost summary");
    workPackageTable(midpoint.items);
    heading("Estimate totals");
    summaryTable([
      { label: "Subtotal", value: pounds(midpoint.subtotal) },
      {
        label: `Contingency ${estimate.contingencyPercent}%`,
        value: pounds(midpoint.contingency),
      },
      { label: `VAT ${estimate.vatRate}%`, value: pounds(midpoint.vat) },
      { label: "Total", value: pounds(midpoint.total) },
      {
        label: "Labour",
        value: `${pounds(midpoint.labour)} / ${midpoint.labourDays.toFixed(1)} days`,
      },
      { label: "Materials", value: pounds(midpoint.materials) },
    ]);
    if (estimate.tasks.length > 0) {
      numberedList(
        estimate.tasks.map(
          (task) => `${task.description} (${task.labourDays.toFixed(1)} days)`,
        ),
        "success",
      );
    }
    if (estimate.materials.length > 0) {
      card(
        "Material schedule",
        estimate.materials
          .map(
            (material) =>
              `${material.name}: ${material.quantity.toLocaleString("en-GB")} ${material.unit} calculated; order ${material.orderQuantity.toLocaleString("en-GB")} ${material.unit}`,
          )
          .join("\n"),
      );
    }
    card("Estimate assumptions", estimate.assumptions.join("\n"));
    if (estimate.pricingMode === "public-reference") {
      card(
        "Estimate confidence",
        "Generic public-reference guidance was used because the supplied evidence was not sufficient for a project-specific price.",
        { accent: colors.risk, background: colors.riskSurface },
      );
    }
    if (estimate.pricingSources.length > 0) {
      card(
        "Verified pricing sources",
        estimate.pricingSources
          .map(
            (source) =>
              `${source.sourceName}: ${source.sourceReference}; effective ${source.effectiveFrom}`,
          )
          .join("\n"),
      );
    }
    card(
      "Estimate status",
      "Each displayed work-package amount is the midpoint of its initial planning range. This is early guidance, not a quotation. Confirm the scope and price before committing to a budget.",
      { accent: colors.muted },
    );
  } else if (enquiry.assessment.estimateNotice) {
    sectionHeading("Estimate information required", "07 / Cost plan");
    card("Why an estimate was not prepared", enquiry.assessment.estimateNotice.reason, {
      accent: colors.risk,
      background: colors.riskSurface,
    });
    numberedList(enquiry.assessment.estimateNotice.nextSteps, "risk");
  }

  sectionHeading("Risks to consider", "08 / Risk register");
  numberedList(enquiry.assessment.risks, "risk");

  sectionHeading("Recommended next steps", "09 / Action plan");
  numberedList(enquiry.assessment.recommendations, "success");

  ensureSpace(78);
  card("Important notice", "This report provides early project guidance only. Confirm planning, design, structural, cost, measurement, and construction decisions with appropriately qualified professionals.", {
    accent: colors.muted,
  });

  const pages = document.getPages();
  pages.forEach((currentPage, index) => {
    currentPage.drawLine({
      color: colors.border,
      end: { x: pageWidth - margin, y: footerTop },
      start: { x: margin, y: footerTop },
      thickness: 0.7,
    });
    currentPage.drawText("BUILDSIMPLE  /  PRIVATE PROJECT DOCUMENT", {
      color: colors.muted,
      font: bold,
      size: 6.5,
      x: margin,
      y: 35,
    });
    const pageLabel = `PAGE ${index + 1} OF ${pages.length}`;
    currentPage.drawText(pageLabel, {
      color: colors.muted,
      font: bold,
      size: 6.5,
      x: pageWidth - margin - bold.widthOfTextAtSize(pageLabel, 6.5),
      y: 35,
    });
  });

  document.setTitle(`BuildSimple project enquiry - ${enquiry.projectType}`);
  document.setAuthor("BuildSimple");
  document.setCreator("BuildSimple project planning");
  document.setProducer("BuildSimple");
  document.setSubject("Corporate project enquiry and assessment report");
  document.setKeywords([
    "BuildSimple",
    "project enquiry",
    "project assessment",
    enquiry.projectType,
  ]);
  return document.save();
}
