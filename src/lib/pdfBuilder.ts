import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

function hexToRgb(hex: string) {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return rgb(r, g, b);
}

function sanitize(text: string): string {
  if (!text) return "";
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\uFFFD/g, "")
    .replace(/[^\x00-\xFF]/g, "");
}

async function getFont(pdfDoc: PDFDocument, fontName: string) {
  // Fuentes estándar
  if (fontName === 'HelveticaBold') return pdfDoc.embedFont(StandardFonts.HelveticaBold);
  if (fontName === 'TimesRoman') return pdfDoc.embedFont(StandardFonts.TimesRoman);
  if (fontName === 'TimesRomanBold') return pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  if (fontName === 'Courier') return pdfDoc.embedFont(StandardFonts.Courier);
  if (fontName === 'CourierBold') return pdfDoc.embedFont(StandardFonts.CourierBold);
  if (fontName === 'Helvetica' || !fontName) return pdfDoc.embedFont(StandardFonts.Helvetica);

  // Fuentes personalizadas (Bodoni, Montserrat, GreatVibes)
  let fileName = 'Bodoni.ttf';
  if (fontName === 'Bodoni') fileName = 'Bodoni.ttf';
  if (fontName === 'Montserrat') fileName = 'Montserrat.ttf';
  if (fontName === 'GreatVibes') fileName = 'GreatVibes.ttf';

  try {
    const res = await fetch(`/fonts/${fileName}`);
    if (res.ok) {
      const fontBytes = await res.arrayBuffer();
      return await pdfDoc.embedFont(fontBytes);
    }
  } catch (err) {
    console.warn("Failed to load custom font", fileName, err);
  }

  // Fallback si no encuentra el archivo
  return pdfDoc.embedFont(StandardFonts.Helvetica);
}

export async function buildPdf(
  templateBase64: string,
  namePos: { x: number; y: number },
  docPos: { x: number; y: number },
  nameStyle: { size: number; color: string; font: string },
  docStyle: { size: number; color: string; font: string },
  nombre: string,
  documento: string
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  
  // Registrar fontkit para soportar fuentes personalizadas TTF
  pdfDoc.registerFontkit(fontkit);

  const base64Data = templateBase64.split(",")[1];
  const imageBytes = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));
  const isPng = templateBase64.startsWith("data:image/png");

  const image = isPng ? await pdfDoc.embedPng(imageBytes) : await pdfDoc.embedJpg(imageBytes);

  const { width, height } = image.scale(1);
  const page = pdfDoc.addPage([width, height]);
  page.drawImage(image, { x: 0, y: 0, width, height });

  // Nombre
  const nFont = await getFont(pdfDoc, nameStyle.font);
  const nSize = nameStyle.size || 48;
  const nColor = hexToRgb(nameStyle.color || "#000000");
  const nText = sanitize(nombre);
  const nW = nFont.widthOfTextAtSize(nText, nSize);
  page.drawText(nText, {
    x: (namePos.x / 100) * width - nW / 2,
    y: height - (namePos.y / 100) * height,
    size: nSize, font: nFont, color: nColor,
  });

  // Documento
  if (documento) {
    const dFont = await getFont(pdfDoc, docStyle.font);
    const dSize = docStyle.size || 28;
    const dColor = hexToRgb(docStyle.color || "#333333");
    const dText = sanitize(documento);
    const dW = dFont.widthOfTextAtSize(dText, dSize);
    page.drawText(dText, {
      x: (docPos.x / 100) * width - dW / 2,
      y: height - (docPos.y / 100) * height,
      size: dSize, font: dFont, color: dColor,
    });
  }

  return await pdfDoc.save();
}
