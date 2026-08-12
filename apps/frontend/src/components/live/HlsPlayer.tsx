'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';

/**
 * HLS playback, two ways.
 *
 * Safari and every browser on iOS play HLS natively — on iOS, Media Source
 * Extensions are unavailable in WKWebView at all, so hls.js could not work
 * there even if we shipped it. So the native path is tried first and, when it
 * exists, nothing else loads. Everyone else dynamically imports hls.js.
 *
 * `hls.js` is never imported at module scope. A static import would land ~150KB
 * in this route's client chunk for every visitor including the Safari users who
 * will never execute it, and would be evaluated during SSR bundling. The
 * dynamic import means the bytes are fetched only by a browser that has already
 * decided it needs them.
 *
 * The full build, not `hls.js/light`: light strips subtitle and alternate-audio
 * handling, and captions on a live news bulletin are not optional.
 */

const HLS_MIME = 'application/vnd.apple.mpegurl';
/** A live origin restarting is the common failure and recovers on its own. */
const MAX_NETWORK_RETRIES = 5;

export default function HlsPlayer({
  src,
  poster,
  captionsUrl,
  captionsLang,
  title,
  autoplay = true,
  className = '',
}: {
  src: string;
  poster?: string | null;
  captionsUrl?: string | null;
  captionsLang?: string | null;
  title: string;
  autoplay?: boolean;
  className?: string;
}) {
  const t = useTranslations('live');
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<'idle' | 'error' | 'unsupported'>('idle');
  const [needsGesture, setNeedsGesture] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    setStatus('idle');
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Guards the async import: a fast unmount would otherwise attach a player
    // to a detached <video> and leak the connection behind it.
    let cancelled = false;
    let destroy: (() => void) | undefined;

    // Read in the effect, never during render — `matchMedia` does not exist on
    // the server, and reading it in render would break hydration.
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    // A viewer who has asked for less motion should not have a moving picture
    // start on its own.
    const wantsAutoplay = autoplay && !reduceMotion;

    const tryPlay = () => {
      if (!wantsAutoplay) {
        setNeedsGesture(true);
        return;
      }
      // Even muted autoplay is refused under some Media Engagement heuristics,
      // so the rejection path has to render a real, focusable play button
      // rather than leaving a dead frame.
      video.play().catch(() => setNeedsGesture(true));
    };

    if (video.canPlayType(HLS_MIME)) {
      video.src = src;
      tryPlay();
      destroy = () => {
        // Without this Chrome keeps the connection open after unmount.
        video.removeAttribute('src');
        video.load();
      };
    } else {
      void (async () => {
        const { default: Hls } = await import('hls.js');
        if (cancelled) return;

        if (!Hls.isSupported()) {
          // Never a blank black box: fall back to the poster and say why.
          setStatus('unsupported');
          return;
        }

        const hls = new Hls({
          liveDurationInfinity: true,
          lowLatencyMode: true,
          enableWorker: true,
          backBufferLength: 30,
        });

        let networkRetries = 0;
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            if (networkRetries >= MAX_NETWORK_RETRIES) {
              hls.destroy();
              setStatus('error');
              return;
            }
            networkRetries += 1;
            // Backs off rather than hammering an origin that is restarting.
            setTimeout(() => hls.startLoad(), 2 ** networkRetries * 250);
            return;
          }
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hls.recoverMediaError();
            return;
          }
          hls.destroy();
          setStatus('error');
        });

        hls.on(Hls.Events.MANIFEST_PARSED, tryPlay);
        hls.attachMedia(video);
        hls.loadSource(src);
        destroy = () => hls.destroy();
      })();
    }

    return () => {
      cancelled = true;
      destroy?.();
    };
  }, [src, autoplay, attempt]);

  return (
    <div className={`relative aspect-video w-full overflow-hidden bg-studio-950 ${className}`}>
      <video
        ref={videoRef}
        poster={poster ?? undefined}
        // Native controls, deliberately. A custom bar for live would need a
        // correctly-labelled scrubber, a focus order and screen-reader names in
        // two languages, and it still could not reproduce the OS-level
        // AirPlay, picture-in-picture and captions menus — which on iOS is the
        // only accessible captions UI there is. The chrome we do draw (the
        // tally, the unmute prompt, the error card) sits outside the video.
        controls
        playsInline
        muted
        preload="none"
        aria-label={title}
        className="size-full"
      >
        {captionsUrl && (
          <track
            kind="captions"
            src={captionsUrl}
            srcLang={captionsLang ?? 'bn'}
            label={captionsLang === 'en' ? 'English' : 'বাংলা'}
          />
        )}
      </video>

      {needsGesture && status === 'idle' && (
        <button
          type="button"
          onClick={() => {
            videoRef.current?.play().catch(() => setStatus('error'));
            setNeedsGesture(false);
          }}
          className="absolute inset-0 grid place-items-center bg-studio-950/55 text-studio-50 backdrop-blur-[2px]"
        >
          <span className="pressable grid size-16 place-items-center bg-accent text-accent-contrast">
            <svg viewBox="0 0 24 24" fill="currentColor" className="size-7 translate-x-px">
              <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
            </svg>
          </span>
          <span className="sr-only">{t('play')}</span>
        </button>
      )}

      {(status === 'error' || status === 'unsupported') && (
        <div className="absolute inset-0 grid place-items-center bg-studio-950/85 p-8 text-center">
          <div>
            <p className="text-body text-studio-100">
              {status === 'error' ? t('playbackFailed') : t('unsupported')}
            </p>
            {status === 'error' && (
              <button
                type="button"
                onClick={retry}
                className="pressable mt-5 inline-flex bg-accent px-5 py-2.5 text-label-sm font-semibold uppercase text-accent-contrast"
              >
                {t('retry')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
