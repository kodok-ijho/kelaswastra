import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
test('focused discovery, search and course filters work on desktop and mobile', async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(
    page.getByRole('heading', {
      name: /Pengetahuan Busana, Tekstil, dan Kain Tradisional Nusantara/,
    }),
  ).toBeVisible();
  await expect(page.locator('.demo-banner')).toContainText('Pendaftaran belum dibuka.');
  if (testInfo.project.name === 'desktop') {
    await expect(page.locator('.discovery-photo img')).toBeVisible();
    await expect
      .poll(() =>
        page
          .locator('.discovery-photo img')
          .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
      )
      .toBe(true);
  } else {
    await expect(page.locator('.discovery-photo')).toBeHidden();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const firstCourse = await page.locator('.course-card').first().boundingBox();
  expect(firstCourse!.y).toBeLessThan(page.viewportSize()!.height);
  await page.screenshot({ path: `docs/preview-${testInfo.project.name}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Batik', exact: true }).click();
  await expect(page.locator('.course-card')).toHaveCount(1);
  await page.getByRole('button', { name: 'Semua kelas', exact: true }).click();
  await expect(page.locator('.course-card')).toHaveCount(3);
  await page.getByRole('searchbox', { name: 'Cari kelas', exact: true }).fill('tenun');
  await page.getByRole('button', { name: 'Cari kelas', exact: true }).click();
  await expect(page).toHaveURL('/kelas?q=tenun');
  await expect(page.getByRole('textbox', { name: 'Cari kelas', exact: true })).toHaveValue('tenun');
  await expect(page.locator('.course-card')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Dasar-dasar tenun', exact: true })).toBeVisible();
  await expect(
    page.getByRole('img', { name: 'Alat tenun tradisional', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator('.course-card')).toHaveCount(1);
  await page.goto('/kelas');
  await page.getByRole('button', { name: 'Batik', exact: true }).click();
  await expect(page.locator('.course-card')).toHaveCount(1);
  await page.getByRole('textbox', { name: 'Cari kelas', exact: true }).fill('tidak-ada-kelas');
  await expect(page.getByRole('heading', { name: 'Belum menemukan kelas?' })).toBeVisible();
  await page.getByRole('button', { name: 'Hapus filter' }).click();
  await expect(page.locator('.course-card')).toHaveCount(3);
  await page.getByRole('combobox', { name: 'Harga kelas', exact: true }).selectOption('gratis');
  await expect(page.locator('.course-card')).toHaveCount(1);
  await page.getByRole('link', { name: 'Mengenal batik', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pendaftaran belum dibuka' })).toBeDisabled();
  await expect(page.getByRole('heading', { name: 'Yang akan kamu pelajari' })).toBeVisible();
  expect(errors).toEqual([]);
});
test('protected routes redirect to login and unconfigured services never simulate checkout', async ({
  page,
  request,
}) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/masuk\?next=/);
  await expect(page.getByRole('button', { name: 'Lanjutkan dengan Google' })).toBeDisabled();
  await expect(
    page.locator('.login-panel').getByText('Pendaftaran belum dibuka.', { exact: false }),
  ).toBeVisible();
  for (const route of ['/pengajar', '/admin', '/belajar/demo', '/checkout/demo']) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/masuk\?next=/);
  }
  const response = await request.post('/api/orders', { data: { courseId: 'demo-course-0' } });
  expect(response.status()).toBe(503);
  expect(await response.json()).toEqual({ error: 'Layanan belum dikonfigurasi.' });
  const manualResponse = await request.post('/api/orders', {
    data: { courseId: 'demo-course-0', paymentMethod: 'manual_transfer' },
  });
  expect(manualResponse.status()).toBe(503);
  const adminQueueResponse = await request.get('/api/admin/manual-transfers');
  expect(adminQueueResponse.status()).toBe(503);
});
test('missing pages and certificates return 404; security headers are present', async ({
  request,
}) => {
  const response = await request.get('/sertifikat/00000000-0000-0000-0000-000000000000');
  expect(response.status()).toBe(404);
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
  expect(response.headers()['x-frame-options']).toBe('DENY');
  expect((await request.get('/halaman-tidak-ada')).status()).toBe(404);
});
test('public pages meet automated WCAG A/AA checks and keyboard skip navigation works', async ({
  page,
}) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Lewati ke konten' })).toBeFocused();
  for (const route of ['/', '/kelas', '/masuk']) {
    await page.goto(route);
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(
      result.violations,
      JSON.stringify(
        result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      ),
    ).toEqual([]);
  }
});
