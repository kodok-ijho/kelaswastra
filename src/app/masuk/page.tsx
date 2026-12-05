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
          <div className="eyebrow" style={{ color: '#d4ad88' }}>
            RUANG UNTUK TERUS BERTUMBUH
          </div>
          <h2>
            Setiap perjalanan
            <br />
            dimulai dari
            <br />
            rasa ingin tahu.
          </h2>
          <p>Temukan pengetahuan, asah keterampilan, dan dekatkan dirimu dengan kekayaan wastra.</p>
        </div>
      </div>
      <div className="login-panel">
        <div>
          <div className="eyebrow">SELAMAT DATANG DI KELASWASTRA</div>
          <h1>Mari mulai belajar.</h1>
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
              Jelajahi kelas terlebih dahulu
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
