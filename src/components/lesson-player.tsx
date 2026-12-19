'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, CheckCircle2, Loader2 } from 'lucide-react';
import { api } from '@/lib/utils';
import type { Lesson } from '@/lib/types';
import { Button } from './ui/button';
type Payload = {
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
export function LessonPlayer({ lessonId }: { lessonId: string }) {
  const [data, setData] = useState<Payload | null>(null),
    [error, setError] = useState(''),
    [trackingError, setTrackingError] = useState(''),
    [completed, setCompleted] = useState(false),
    [watched, setWatched] = useState(0),
    [busy, setBusy] = useState(false),
    [reloading, setReloading] = useState(false),
    [downloadingId, setDownloadingId] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null),
    session = useRef<string | null>(null),
    sequence = useRef(0),
    anchor = useRef(0),
    observed = useRef(0),
    restore = useRef(0),
    chain = useRef(Promise.resolve()),
    mounted = useRef(true),
    router = useRouter();
  const load = useCallback(
    async (preserve = false) => {
      try {
        await chain.current;
        const position = preserve && video.current ? video.current.currentTime : null;
        const playing = !!video.current && !video.current.paused;
        const result = await api<Payload>(`/api/lessons/${lessonId}`);
        if (!mounted.current) return;
        session.current = result.sessionId;
        sequence.current = 0;
        anchor.current = position ?? result.position;
        observed.current = anchor.current;
        restore.current = anchor.current;
        setData(result);
        setCompleted(result.completed);
        setWatched(result.watchedSeconds);
        setError('');
        setTrackingError('');
        if (playing)
          setTimeout(() => {
            void video.current?.play().catch(() => {});
          }, 100);
      } catch (e) {
        if (mounted.current)
          setError(e instanceof Error ? e.message : 'Pelajaran belum dapat dimuat.');
      }
    },
    [lessonId],
  );
  useEffect(() => {
    mounted.current = true;
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => {
      clearTimeout(timer);
      mounted.current = false;
    };
  }, [load]);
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
    }, 8000);
    const renew = setTimeout(
      () => {
        send();
        void load(true);
      },
      Math.max(1000, data.urlExpiresAt - Date.now() - 60000),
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
        <Loader2 className="spin" color="white" aria-label="Memuat materi" />
      </div>
    );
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
                if (el) {
                  el.currentTime = Math.min(restore.current, el.duration || restore.current);
                  observed.current = el.currentTime;
                }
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
                if (!video.current?.seeking) send();
              }}
              onEnded={() => {
                send();
                void chain.current.then(() => router.refresh());
              }}
              onError={() => {
                setTrackingError('Pemutaran terhenti. Perbarui akses video untuk melanjutkan.');
              }}
            />
            <p className="sr-only">
              Tonton sedikitnya 90 persen bagian video untuk menyelesaikan pelajaran.
            </p>
          </div>
          <div className="player-status">
            <span>
              {completed ? (
                <span style={{ display: 'flex', gap: 6, alignItems: 'center', color: '#47643d' }}>
                  <CheckCircle2 size={16} />
                  Pelajaran selesai
                </span>
              ) : watched ? (
                `${Math.min(100, Math.floor((watched / Number(data.lesson.duration_seconds)) * 100))}% bagian video ditonton`
              ) : (
                'Tonton sedikitnya 90% untuk menyelesaikan pelajaran.'
              )}
            </span>
            <label>
              Kecepatan{' '}
              <select
                aria-label="Kecepatan video"
                defaultValue="1"
                onChange={(e) => {
                  if (video.current) video.current.playbackRate = Number(e.target.value);
                }}
                style={{ padding: '5px 28px 5px 8px', marginLeft: 6 }}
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
                  await load(true);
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
                <Download size={15} />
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
