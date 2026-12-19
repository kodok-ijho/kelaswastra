'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, CheckCircle2, Loader2 } from 'lucide-react';
import { api } from '@/lib/utils';
import type { Lesson } from '@/lib/types';
import { Button } from './ui/button';

export type LessonPayload = {
  lesson: Lesson;
  body: string;
  attachments: { id: string; filename: string; size_bytes: number }[];
  url: string | null;
  urlExpiresAt: number;
  sessionId: string | null;
  position: number;
  completed: boolean;
  watchedSeconds: number;
  preview: boolean;
};

const HEARTBEAT_MS = 15000;
const RENEW_BUFFER_MS = 60000;
const EXPIRY_GRACE_MS = 30000;

export function LessonPlayer({
  lessonId,
  initialData = null,
}: {
  lessonId: string;
  initialData?: LessonPayload | null;
}) {
  const [data, setData] = useState<LessonPayload | null>(initialData),
    [error, setError] = useState(''),
    [trackingError, setTrackingError] = useState(''),
    [completed, setCompleted] = useState(initialData?.completed ?? false),
    [watched, setWatched] = useState(initialData?.watchedSeconds ?? 0),
    [buffering, setBuffering] = useState(false),
    [busy, setBusy] = useState(false),
    [reloading, setReloading] = useState(false),
    [downloadingId, setDownloadingId] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null),
    session = useRef<string | null>(initialData?.sessionId ?? null),
    sequence = useRef(0),
    anchor = useRef(initialData?.position ?? 0),
    observed = useRef(initialData?.position ?? 0),
    restore = useRef(initialData?.position ?? 0),
    pendingPlay = useRef(false),
    urlExpired = useRef(false),
    autoRetried = useRef(false),
    renewing = useRef(false),
    chain = useRef(Promise.resolve()),
    mounted = useRef(true),
    router = useRouter();

  const load = useCallback(
    async (preserve = false, autoPlay = false) => {
      if (renewing.current) return;
      renewing.current = true;
      try {
        await chain.current;
        const position = preserve && video.current ? video.current.currentTime : null;
        const wasPlaying = !!video.current && !video.current.paused;
        pendingPlay.current = autoPlay || wasPlaying;
        const result = await api<LessonPayload>(`/api/lessons/${lessonId}`);
        if (!mounted.current) return;
        session.current = result.sessionId;
        sequence.current = 0;
        anchor.current = position ?? result.position;
        observed.current = anchor.current;
        restore.current = anchor.current;
        urlExpired.current = false;
        autoRetried.current = false;
        setData(result);
        setCompleted(result.completed);
        setWatched(result.watchedSeconds);
        setError('');
        setTrackingError('');
      } catch (e) {
        pendingPlay.current = false;
        if (mounted.current) {
          const message = e instanceof Error ? e.message : 'Pelajaran belum dapat dimuat.';
          if (preserve) setTrackingError(message);
          else setError(message);
        }
      } finally {
        renewing.current = false;
      }
    },
    [lessonId],
  );

  useEffect(() => {
    mounted.current = true;
    if (initialData) {
      return () => {
        mounted.current = false;
      };
    }
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => {
      clearTimeout(timer);
      mounted.current = false;
    };
  }, [initialData, load]);

  const send = useCallback((seek = false, position?: number) => {
    const el = video.current,
      sid = session.current;
    if (!el || !sid) return;
    const to = position ?? el.currentTime,
      from = anchor.current;
    if (!seek && to <= from) return;
    anchor.current = to;
    chain.current = chain.current.then(async () => {
      if (session.current !== sid) return;
      const seq = sequence.current + 1;
      const payload = { sessionId: sid, seq, from: seek ? to : from, to, position: to, seek };
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const r = await api<{ completed_at: string | null; watched_seconds: number }>(
            '/api/progress',
            payload,
          );
          sequence.current = seq;
          if (mounted.current) {
            setCompleted(!!r.completed_at);
            setWatched(Number(r.watched_seconds));
            setTrackingError('');
          }
          return;
        } catch (e) {
          if (attempt < 2) {
            await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
            continue;
          }
          session.current = null;
          if (mounted.current)
            setTrackingError(e instanceof Error ? e.message : 'Progres belum tersimpan.');
        }
      }
    });
  }, []);

  useEffect(
    () => () => {
      send();
    },
    [send],
  );

  useEffect(() => {
    if (!data?.url) return;
    const heartbeat = setInterval(() => {
      const el = video.current;
      if (el && !el.paused && !el.seeking) send();
    }, HEARTBEAT_MS);
    const renew = setTimeout(
      () => {
        const el = video.current;
        if (el && !el.paused && document.visibilityState === 'visible') {
          send();
          void load(true, true);
        } else {
          urlExpired.current = true;
        }
      },
      Math.max(1000, data.urlExpiresAt - Date.now() - RENEW_BUFFER_MS),
    );
    const leaving = () => {
      if (document.visibilityState === 'hidden') send();
    };
    document.addEventListener('visibilitychange', leaving);
    return () => {
      clearInterval(heartbeat);
      clearTimeout(renew);
      document.removeEventListener('visibilitychange', leaving);
    };
  }, [data, send, load]);

  if (error)
    return (
      <div className="empty-state">
        <h2>Materi belum dapat dibuka.</h2>
        <p role="alert">{error}</p>
        <Button onClick={() => load()}>Coba kembali</Button>
      </div>
    );

  if (!data)
    return (
      <div className="video-frame">
        <div className="video-loader" role="status" aria-live="polite">
          <Loader2 size={24} className="spin" aria-hidden="true" />
          <span>Memuat pelajaran…</span>
        </div>
      </div>
    );

  const durationSeconds = Number(data.lesson.duration_seconds) || 0;
  const watchedPercent =
    durationSeconds > 0 ? Math.min(100, Math.floor((watched / durationSeconds) * 100)) : 0;

  return (
    <>
      {data.preview && (
        <div className="notice">
          Pratinjau pengajar. Pemutaran ini tidak menambah progres peserta.
        </div>
      )}
      {data.lesson.kind === 'video' ? (
        <>
          <div className="video-frame">
            <video
              ref={video}
              src={data.url || undefined}
              controls
              playsInline
              preload="metadata"
              controlsList="nodownload"
              onLoadedMetadata={() => {
                const el = video.current;
                if (!el) return;
                el.currentTime = Math.min(restore.current, el.duration || restore.current);
                observed.current = el.currentTime;
                if (pendingPlay.current) {
                  pendingPlay.current = false;
                  void el.play().catch(() => {});
                }
              }}
              onPlay={() => {
                const el = video.current;
                if (
                  el &&
                  data.url &&
                  (urlExpired.current || Date.now() >= data.urlExpiresAt - EXPIRY_GRACE_MS)
                ) {
                  el.pause();
                  urlExpired.current = false;
                  void load(true, true);
                }
              }}
              onWaiting={() => setBuffering(true)}
              onStalled={() => setBuffering(true)}
              onCanPlay={() => setBuffering(false)}
              onPlaying={() => {
                setBuffering(false);
                setTrackingError('');
              }}
              onTimeUpdate={() => {
                if (video.current && !video.current.seeking)
                  observed.current = video.current.currentTime;
              }}
              onSeeking={() => {
                const previous = observed.current;
                if (previous > anchor.current && previous - anchor.current < 35)
                  send(false, previous);
              }}
              onSeeked={() => send(true)}
              onPause={() => {
                setBuffering(false);
                if (!video.current?.seeking) send();
              }}
              onEnded={() => {
                setBuffering(false);
                send();
                void chain.current.then(() => router.refresh());
              }}
              onError={() => {
                setBuffering(false);
                if (typeof navigator !== 'undefined' && !navigator.onLine) {
                  setTrackingError(
                    'Koneksi internet terputus. Periksa jaringan lalu lanjutkan pemutaran.',
                  );
                  return;
                }
                if (
                  data.url &&
                  !autoRetried.current &&
                  (urlExpired.current || Date.now() >= data.urlExpiresAt - EXPIRY_GRACE_MS)
                ) {
                  autoRetried.current = true;
                  urlExpired.current = false;
                  void load(true, true);
                  return;
                }
                setTrackingError(
                  'Pemutaran terhenti karena gangguan jaringan. Perbarui akses video untuk melanjutkan.',
                );
              }}
            />
            {buffering && (
              <div className="video-buffering" role="status" aria-live="polite">
                <Loader2 size={16} className="spin" aria-hidden="true" />
                <span>Menyangga video…</span>
              </div>
            )}
            <p className="sr-only">
              Tonton sedikitnya 90 persen bagian video untuk menyelesaikan pelajaran.
            </p>
          </div>
          <div className="player-status">
            <span>
              {completed ? (
                <span style={{ display: 'flex', gap: 6, alignItems: 'center', color: '#47643d' }}>
                  <CheckCircle2 size={16} aria-hidden="true" />
                  Pelajaran selesai
                </span>
              ) : watched ? (
                `${watchedPercent}% bagian video ditonton`
              ) : (
                'Tonton sedikitnya 90% untuk menyelesaikan pelajaran.'
              )}
            </span>
            <label className="speed-control">
              <span>Kecepatan</span>
              <select
                className="speed-select"
                aria-label="Kecepatan video"
                defaultValue="1"
                onChange={(e) => {
                  if (video.current) video.current.playbackRate = Number(e.target.value);
                }}
              >
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </label>
          </div>
          {data.body && <div className="reading-content">{data.body}</div>}
        </>
      ) : (
        <>
          <div className="reading-content">{data.body}</div>
          <div style={{ marginTop: 20 }}>
            <Button
              disabled={completed || data.preview}
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api('/api/reading', { lessonId });
                  setCompleted(true);
                  router.refresh();
                } catch (e) {
                  setTrackingError(e instanceof Error ? e.message : 'Progres belum tersimpan.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              {completed ? 'Bacaan selesai' : busy ? 'Menyimpan…' : 'Tandai bacaan selesai'}
            </Button>
          </div>
        </>
      )}
      {trackingError && (
        <div className="notice" role="status">
          {trackingError}
          <div style={{ marginTop: 10 }}>
            <Button
              variant="outline"
              size="sm"
              loading={reloading}
              onClick={async () => {
                setReloading(true);
                try {
                  await load(true, true);
                } finally {
                  setReloading(false);
                }
              }}
            >
              {reloading ? 'Memperbarui…' : 'Perbarui akses dan lanjutkan'}
            </Button>
          </div>
        </div>
      )}
      {data.attachments.length > 0 && (
        <section className="lesson-attachments">
          <h2>Materi pendukung</h2>
          {data.attachments.map((a) => (
            <button
              type="button"
              key={a.id}
              disabled={downloadingId === a.id}
              onClick={async () => {
                setDownloadingId(a.id);
                try {
                  const r = await api<{ url: string }>(`/api/assets/${a.id}`);
                  window.location.assign(r.url);
                } catch (e) {
                  setTrackingError(e instanceof Error ? e.message : 'Unduhan gagal.');
                } finally {
                  setDownloadingId(null);
                }
              }}
            >
              {downloadingId === a.id ? (
                <Loader2 size={15} className="spin" aria-hidden="true" />
              ) : (
                <Download size={15} aria-hidden="true" />
              )}
              {downloadingId === a.id ? `Menyiapkan ${a.filename}…` : a.filename}
              <span className="muted">({(a.size_bytes / 1024 ** 2).toFixed(1)} MB)</span>
            </button>
          ))}
        </section>
      )}
    </>
  );
}
