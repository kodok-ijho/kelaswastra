import 'server-only';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import QRCode from 'qrcode';
import type { Certificate } from '../types';
import { appUrl } from './config';
import { dateLabel } from '../domain/rules';
export async function certificatePdf(c: Certificate) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(
    await readFile(path.join(process.cwd(), 'public/fonts/DejaVuSans.ttf')),
    { subset: true },
  );
  const page = pdf.addPage([842, 595]);
  const ink = rgb(0.16, 0.21, 0.18),
    brown = rgb(0.55, 0.32, 0.19);
  page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: rgb(0.98, 0.97, 0.94) });
  page.drawRectangle({ x: 24, y: 24, width: 794, height: 547, borderWidth: 1, borderColor: brown });
  function line(text: string, y: number, size: number, color = ink) {
    let actual = size;
    while (font.widthOfTextAtSize(text, actual) > 700 && actual > 10) actual--;
    page.drawText(text, {
      x: (842 - font.widthOfTextAtSize(text, actual)) / 2,
      y,
      size: actual,
      font,
      color,
    });
  }
  line('KELASWASTRA', 510, 18, brown);
  line('SERTIFIKAT PENYELESAIAN', 450, 28);
  line('Diberikan kepada', 392, 13);
  line(c.learner_name, 346, 30);
  line('telah menyelesaikan kelas', 306, 13);
  line(c.course_title, 266, 22);
  line(`Disetujui oleh ${c.reviewer_name}`, 211, 13);
  line(dateLabel(c.issued_at), 183, 12);
  const qr = await pdf.embedPng(
    await QRCode.toBuffer(`${appUrl()}/sertifikat/${c.code}`, { width: 160, margin: 1 }),
  );
  page.drawImage(qr, { x: 382, y: 76, width: 78, height: 78 });
  line(c.code, 54, 9, brown);
  pdf.setTitle(`Sertifikat KelasWastra - ${c.learner_name}`);
  pdf.setAuthor('KelasWastra');
  return pdf.save();
}
