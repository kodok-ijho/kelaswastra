import { it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { certificatePdf } from '../src/lib/server/pdf';
it('generates a downloadable certificate with Unicode names and a verification code', async () => {
  const bytes = await certificatePdf({
    id: 'test',
    code: 'b97ec964-a471-4ee5-800b-f176ee3d29ab',
    enrollment_id: 'test',
    learner_name: 'Peserta Uji — Éka',
    course_title: 'Kelas Uji Batik dan Tekstil',
    reviewer_name: 'Pengajar Uji',
    issued_at: '2026-12-03T10:00:00Z',
  });
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPages()).toHaveLength(1);
  expect(pdf.getTitle()).toBe('Sertifikat KelasWastra - Peserta Uji — Éka');
  expect(bytes.length).toBeGreaterThan(5000);
});
