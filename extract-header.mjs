import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFileSync } from 'fs';

const filePath = 'D:\\PROJETOS\\conferencia-docente-v1\\arquivos-teste\\CLASSIS BOA VIAGEM 1.0 20262.PDF';

const data = new Uint8Array(readFileSync(filePath));
const doc = await pdfjsLib.getDocument({ data }).promise;
const page = await doc.getPage(1);
const viewport = page.getViewport({ scale: 1 });

const textContent = await page.getTextContent();

console.log(`Page dimensions: ${viewport.width} x ${viewport.height} points`);
console.log(`Page dimensions: ${(viewport.width * 25.4 / 72).toFixed(2)} x ${(viewport.height * 25.4 / 72).toFixed(2)} mm`);
console.log(`Total text items: ${textContent.items.length}\n`);

const items = textContent.items.map(item => {
  const tx = item.transform;
  // PDF coordinates: y from bottom. Convert to mm from top.
  const xPt = tx[4];
  const yPt = tx[5];
  const xMm = xPt * 25.4 / 72;
  const yMm = (viewport.height - yPt) * 25.4 / 72;
  return {
    text: item.str,
    xMm: Math.round(xMm * 100) / 100,
    yMm: Math.round(yMm * 100) / 100,
    fontName: item.fontName,
    fontSize: Math.abs(tx[0]) || Math.abs(tx[3]),
  };
}).sort((a, b) => a.yMm - b.yMm || a.xMm - b.xMm);

console.log('=== HEADER AREA (y=0 to y=80mm) ===');
const header = items.filter(i => i.yMm >= 0 && i.yMm <= 80);
for (const i of header) {
  console.log(`  text: "${i.text}"  x: ${i.xMm}mm  y: ${i.yMm}mm  font: ${i.fontName}  size: ${i.fontSize}`);
}
console.log(`  (${header.length} items)\n`);

console.log('=== FIRST COURSE SECTION + TABLE HEADER (y=80 to y=120mm) ===');
const section = items.filter(i => i.yMm > 80 && i.yMm <= 120);
for (const i of section) {
  console.log(`  text: "${i.text}"  x: ${i.xMm}mm  y: ${i.yMm}mm  font: ${i.fontName}  size: ${i.fontSize}`);
}
console.log(`  (${section.length} items)\n`);
