import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'fs';
import path from 'path';

const PDF_PATH = String.raw`D:\PROJETOS\conferencia-docente-v1\arquivos-teste\CLASSIS BOA VIAGEM 1.0 20262.PDF`;
const PAGES_TO_ANALYZE = [1, 2, 13, 37];
const MM_PER_PT = 25.4 / 72;

async function main() {
  const data = new Uint8Array(fs.readFileSync(PDF_PATH));
  const doc = await getDocument({ data }).promise;

  console.log(`=== PDF LOADED: ${doc.numPages} pages total ===\n`);

  for (const pageNum of PAGES_TO_ANALYZE) {
    if (pageNum > doc.numPages) {
      console.log(`\n=== PAGE ${pageNum}: DOES NOT EXIST (only ${doc.numPages} pages) ===\n`);
      continue;
    }

    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1.0 });
    const widthMM = viewport.width * MM_PER_PT;
    const heightMM = viewport.height * MM_PER_PT;

    console.log(`\n${'='.repeat(80)}`);
    console.log(`=== PAGE ${pageNum} ===`);
    console.log(`Page dimensions: ${viewport.width.toFixed(1)} x ${viewport.height.toFixed(1)} pts = ${widthMM.toFixed(1)} x ${heightMM.toFixed(1)} mm`);
    console.log(`${'='.repeat(80)}\n`);

    const content = await page.getTextContent();
    const items = content.items;

    // Collect all text items with position info
    const textItems = [];
    for (const item of items) {
      if (!item.str || item.str.trim() === '') continue;
      const tx = item.transform;
      // PDF coords: [a, b, c, d, e, f] where e=x, f=y (bottom-left origin)
      const x = tx[4];
      const y = tx[5];
      const w = item.width;
      const h = item.height;
      textItems.push({
        text: item.str,
        x, y, w, h,
        xMM: (x * MM_PER_PT).toFixed(2),
        yMM: (y * MM_PER_PT).toFixed(2),
        wMM: (w * MM_PER_PT).toFixed(2),
        hMM: (h * MM_PER_PT).toFixed(2),
      });
    }

    // Group items by Y proximity (within ~2mm = ~5.67 pts)
    const Y_THRESHOLD = 5.67;
    textItems.sort((a, b) => b.y - a.y); // top to bottom

    const lines = [];
    let currentLine = [];
    let currentY = null;

    for (const item of textItems) {
      if (currentY === null || Math.abs(item.y - currentY) < Y_THRESHOLD) {
        currentLine.push(item);
        if (currentY === null) currentY = item.y;
      } else {
        if (currentLine.length > 0) {
          currentLine.sort((a, b) => a.x - b.x);
          lines.push({ y: currentY, items: currentLine });
        }
        currentLine = [item];
        currentY = item.y;
      }
    }
    if (currentLine.length > 0) {
      currentLine.sort((a, b) => a.x - b.x);
      lines.push({ y: currentY, items: currentLine });
    }

    // Print all grouped lines
    console.log(`--- ALL GROUPED LINES (${lines.length} lines, ${textItems.length} items) ---\n`);
    for (const line of lines) {
      const yMM = (line.y * MM_PER_PT).toFixed(1);
      const parts = line.items.map(item => {
        const xMM = (item.x * MM_PER_PT).toFixed(1);
        return `[x=${xMM}mm,w=${item.wMM}mm] "${item.text}"`;
      });
      console.log(`  Y=${yMM}mm: ${parts.join('  ')}`);
    }

    // First page specifics
    if (pageNum === 1) {
      console.log(`\n${'='.repeat(80)}`);
      console.log(`=== PAGE 1: HEADER ANALYSIS (top 40mm) ===`);
      console.log(`${'='.repeat(80)}\n`);

      const headerItems = textItems.filter(item => {
        const yMM = item.y * MM_PER_PT;
        return yMM >= (heightMM - 40);
      });

      console.log(`Items in top 40mm (from Y=${(heightMM - 40).toFixed(1)}mm to Y=${heightMM.toFixed(1)}mm):`);
      for (const item of headerItems.sort((a, b) => b.y - a.y || a.x - b.x)) {
        console.log(`  [x=${item.xMM}mm, y=${item.yMM}mm, w=${item.wMM}mm, h=${item.hMM}mm] "${item.text}"`);
      }

      // Raw text header area (y=0 to y=30mm from TOP)
      console.log(`\n--- RAW TEXT: Top 30mm (header) ---`);
      console.log(`(In PDF coords, top = Y=${heightMM.toFixed(1)}mm, so top 30mm = Y=${(heightMM - 30).toFixed(1)}mm to Y=${heightMM.toFixed(1)}mm)\n`);
      const topItems = textItems
        .filter(item => (item.y * MM_PER_PT) >= (heightMM - 30))
        .sort((a, b) => b.y - a.y || a.x - b.x);
      for (const item of topItems) {
        console.log(`  [x=${item.xMM}mm, y=${item.yMM}mm] "${item.text}"`);
      }

      // Raw text first table header area (30-50mm from TOP)
      console.log(`\n--- RAW TEXT: 30mm to 50mm from top (first table header) ---`);
      console.log(`(Y=${(heightMM - 50).toFixed(1)}mm to Y=${(heightMM - 30).toFixed(1)}mm)\n`);
      const tableHeaderItems = textItems
        .filter(item => {
          const yMM = item.y * MM_PER_PT;
          return yMM >= (heightMM - 50) && yMM < (heightMM - 30);
        })
        .sort((a, b) => b.y - a.y || a.x - b.x);
      for (const item of tableHeaderItems) {
        console.log(`  [x=${item.xMM}mm, y=${item.yMM}mm] "${item.text}"`);
      }

      // Approximate column boundaries
      console.log(`\n--- APPROXIMATE COLUMN BOUNDARIES (based on all items) ---\n`);
      const allX = textItems.map(i => i.x * MM_PER_PT).sort((a, b) => a - b);
      const uniqueX = [...new Set(allX.map(x => parseFloat(x.toFixed(1))))].sort((a, b) => a - b);

      // Find clusters of X positions (columns)
      const colBoundaries = [];
      let clusterStart = uniqueX[0];
      let clusterEnd = uniqueX[0];
      for (let i = 1; i < uniqueX.length; i++) {
        if (uniqueX[i] - uniqueX[i - 1] < 3) {
          clusterEnd = uniqueX[i];
        } else {
          colBoundaries.push({ start: clusterStart, end: clusterEnd });
          clusterStart = uniqueX[i];
          clusterEnd = uniqueX[i];
        }
      }
      colBoundaries.push({ start: clusterStart, end: clusterEnd });

      console.log(`Column clusters (X position ranges in mm):`);
      for (let i = 0; i < colBoundaries.length; i++) {
        const b = colBoundaries[i];
        const gap = i < colBoundaries.length - 1 ? `  (gap: ${(colBoundaries[i + 1].start - b.end).toFixed(1)}mm)` : '';
        console.log(`  Col ${i + 1}: x=${b.start.toFixed(1)}mm to x=${b.end.toFixed(1)}mm${gap}`);
      }

      // Also print all unique X positions for reference
      console.log(`\nAll unique X positions (mm): ${uniqueX.join(', ')}`);
    }
  }

  console.log('\n=== DONE ===');
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
