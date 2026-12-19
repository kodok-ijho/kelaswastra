import Link from 'next/link';
import { FabricArt } from '@/components/brand';
import { Button } from '@/components/ui/button';
import { safeNext } from '@/lib/domain/rules';
import { configured } from '@/lib/server/config';
import { currentActor } from '@/lib/server/auth';
import { redirect } from 'next/navigation';
export const metadata = { title: 'Masuk' };
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  const next = safeNext(params.next || null);
  if (await currentActor()) redirect(next);
  const ready = configured();
  return (
    <div className="login-layout">
      <div className="login-art">
        <FabricArt kind="indigo" id="login-art" />
        <div className="login-art-copy">
          <h2>
            Kenali seratnya,
            <br />
            pahami kainnya.
          </h2>
          <p>
            Pelajari pengenalan serat, klasifikasi tekstil, teknik batik, tenun, dan kain
            tradisional Nusantara secara bertahap.
          </p>
        </div>
      </div>
      <div className="login-panel">
        <div>
          <h1>Masuk ke KelasWastra.</h1>
          <p>
            Masuk atau buat akun menggunakan Google untuk menyimpan kelas dan progres belajarmu.
          </p>
          {!ready ? (
            <>
              <Button className="google-button" disabled>
                <span className="google-mark">G</span>Lanjutkan dengan Google
              </Button>
              <div className="notice">
                Pendaftaran belum dibuka. KelasWastra sedang menyiapkan layanan akun dan
                pembelajaran.
              </div>
            </>
          ) : (
            <Button asChild className="google-button">
              <a href={`/auth/start?next=${encodeURIComponent(next)}`}>
                <span className="google-mark">G</span>Lanjutkan dengan Google
              </a>
            </Button>
          )}
          {params.error && ready && (
            <p className="form-error" role="alert">
              Proses masuk belum berhasil. Silakan coba lagi.
            </p>
          )}
          <div className="fine-print">
            Dengan melanjutkan, kamu menyetujui <Link href="/informasi">ketentuan layanan</Link> dan{' '}
            <Link href="/informasi#privasi">kebijakan privasi</Link> KelasWastra.
          </div>
          <div style={{ marginTop: 30 }}>
            <Link className="underlined-link" href="/kelas">
              Lihat daftar kelas terlebih dahulu
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
