import {
  PDFDocument,
  StandardFonts,
  type PDFFont,
  type PDFPage,
  rgb,
} from "pdf-lib";

type ReportPhoto = {
  originalName: string;
  description: string;
  observation: string;
};

type ReportEnquiry = {
  projectType: string;
  budget: string;
  timeline: string;
  location: string;
  requirements: string;
  contact: string;
  additionalInformation: string;
  followUpAnswers: { question: string; answer: string }[];
  assessment: {
    summary: string;
    feasibility: string;
    risks: string[];
    recommendations: string[];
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
  let page!: PDFPage;
  let y = 0;

  function addPage() {
    page = document.addPage([pageWidth, pageHeight]);
    y = pageHeight - margin;
    page.drawText("BuildSimple", {
      color: rgb(0.11, 0.31, 0.85),
      font: bold,
      size: 12,
      x: margin,
      y,
    });
    page.drawText("CONFIRMED PROJECT ENQUIRY", {
      color: rgb(0.39, 0.45, 0.55),
      font: bold,
      size: 8,
      x: pageWidth - margin - 145,
      y: y + 1,
    });
    y -= 28;
  }

  function ensureSpace(height: number) {
    if (y - height < margin) {
      addPage();
    }
  }

  function text(
    value: string,
    options: {
      color?: ReturnType<typeof rgb>;
      font?: PDFFont;
      size?: number;
      spacing?: number;
      width?: number;
    } = {},
  ) {
    const selectedFont = options.font ?? regular;
    const size = options.size ?? 10;
    const lineHeight = size * 1.45;
    const lines = wrapText(
      pdfText(value),
      selectedFont,
      size,
      options.width ?? contentWidth,
    );
    ensureSpace(lines.length * lineHeight + (options.spacing ?? 0));
    for (const line of lines) {
      page.drawText(line, {
        color: options.color ?? rgb(0.2, 0.25, 0.34),
        font: selectedFont,
        size,
        x: margin,
        y,
      });
      y -= lineHeight;
    }
    y -= options.spacing ?? 0;
  }

  function heading(value: string) {
    ensureSpace(34);
    y -= 8;
    page.drawText(pdfText(value.toUpperCase()), {
      color: rgb(0.11, 0.31, 0.85),
      font: bold,
      size: 9,
      x: margin,
      y,
    });
    y -= 22;
  }

  function labelValue(label: string, value: string) {
    ensureSpace(34);
    page.drawText(label.toUpperCase(), {
      color: rgb(0.39, 0.45, 0.55),
      font: bold,
      size: 7.5,
      x: margin,
      y,
    });
    y -= 14;
    text(value, { size: 10.5, spacing: 8 });
  }

  addPage();
  text("Project Enquiry Report", {
    color: rgb(0.06, 0.09, 0.16),
    font: bold,
    size: 24,
    spacing: 5,
  });
  text(`${enquiry.projectType} · ${enquiry.location}`, {
    color: rgb(0.29, 0.33, 0.42),
    font: bold,
    size: 13,
    spacing: 18,
  });

  heading("Project overview");
  labelValue("Project type", enquiry.projectType);
  labelValue("Budget", enquiry.budget);
  labelValue("Timeline", enquiry.timeline);
  labelValue("Location", enquiry.location);
  labelValue("Requirements", enquiry.requirements);
  labelValue("Client contact", enquiry.contact);

  heading("Clarification details");
  if (enquiry.followUpAnswers.length === 0) {
    text("No follow-up questions were required.", { spacing: 8 });
  } else {
    enquiry.followUpAnswers.forEach(({ question, answer }, index) => {
      text(`${index + 1}. ${question}`, {
        color: rgb(0.08, 0.2, 0.45),
        font: bold,
        size: 10,
        spacing: 3,
      });
      text(answer, { spacing: 10 });
    });
  }

  heading("Additional information");
  text(enquiry.additionalInformation || "None supplied.", { spacing: 8 });

  if (enquiry.photos.length > 0) {
    heading("Project photos");
    enquiry.photos.forEach((photo, index) => {
      text(`Photo ${index + 1}: ${photo.originalName}`, {
        color: rgb(0.08, 0.2, 0.45),
        font: bold,
        size: 10,
        spacing: 3,
      });
      text(`Client description: ${photo.description}`, { spacing: 3 });
      text(`BuildSimple observation: ${photo.observation}`, { spacing: 10 });
    });
  }

  heading("BuildSimple assessment");
  text(enquiry.assessment.summary, {
    color: rgb(0.06, 0.09, 0.16),
    font: bold,
    size: 13,
    spacing: 8,
  });
  text(enquiry.assessment.feasibility, { spacing: 10 });

  heading("Risks to consider");
  enquiry.assessment.risks.forEach((risk) => text(`• ${risk}`, { spacing: 5 }));

  heading("Recommended next steps");
  enquiry.assessment.recommendations.forEach((recommendation) =>
    text(`• ${recommendation}`, { spacing: 5 }),
  );

  const generatedAt = new Date().toLocaleString("en-GB", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/London",
  });
  ensureSpace(50);
  y -= 15;
  page.drawLine({
    color: rgb(0.88, 0.9, 0.94),
    end: { x: pageWidth - margin, y },
    start: { x: margin, y },
    thickness: 1,
  });
  y -= 18;
  text(`Generated by BuildSimple on ${generatedAt}.`, {
    color: rgb(0.39, 0.45, 0.55),
    size: 8,
  });

  document.setTitle(`BuildSimple project enquiry - ${enquiry.projectType}`);
  document.setAuthor("BuildSimple");
  document.setSubject("Confirmed project enquiry");
  return document.save();
}
