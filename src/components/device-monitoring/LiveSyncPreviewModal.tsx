import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Maximize, Minimize, Volume2, VolumeX } from 'lucide-react';
import { useDeviceLivePlayback } from '../../hooks/useMonitoring';
import { resolveStorageUrl } from '../../lib/libraryType';
import {
  canRealignAfterBuffering,
  positionInClip,
  previewDrift,
  previewPlaybackRate,
  readPreviewClock,
  reconcilePreviewClock,
  shouldLoopPreview,
  type PreviewClock,
} from '../../lib/livePreviewSync.mjs';
import {
  HD226_OUTPUT_LABEL,
  isHd226Device,
  resolveScreenOutputLabel,
} from '../../lib/screenOutputLabels';
import { Badge, Modal, ModalBody } from '../ui';

const POLL_MS = 8_000;
const PREVIEW_TICK_MS = 250;
type PreviewVideoState = 'loading' | 'playing' | 'buffering' | 'ended' | 'error';

export interface LiveSyncPreviewModalProps {
  open: boolean;
  onClose: () => void;
  deviceId: string | null;
  deviceName: string;
  screenKey: string;
  fallbackTitle?: string;
  fallbackThumbnail?: string;
  deviceModel?: string | null;
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatPlaybackResolution(
  resolution: string | null | undefined,
  frameRate: number | null | undefined,
  output: string | null | undefined,
): string {
  const source = `${resolution ?? ''} ${output ?? ''}`;
  const dims = source.match(/(\d{3,5})\s*[x×]\s*(\d{3,5})/i);
  if (!dims) return '—';
  const fpsFromRate =
    frameRate != null && Number.isFinite(frameRate) && frameRate > 0
      ? Math.round(frameRate)
      : null;
  const fpsFromText = source.match(/[x×]\s*\d{3,5}\s*[x×]\s*(\d{2,3})\s*p/i)?.[1];
  const fps = fpsFromRate ?? (fpsFromText ? Number(fpsFromText) : null);
  const size = `${Number(dims[1])} × ${Number(dims[2])}`;
  return fps ? `${size} · ${fps}p` : size;
}

function resolvePreviewCopy(
  screenKey: string,
  source: string | null | undefined,
  deviceModel?: string | null,
) {
  if (isHd226Device(deviceModel)) {
    return {
      title: 'Custom display',
      description: 'Dedicated HD226 output — assigned category content',
      output: HD226_OUTPUT_LABEL,
      contentLabel: 'Now Playing' as string | null,
    };
  }
  const key = screenKey.toUpperCase();
  if (source === 'HTML_UI' || key === 'SCREEN_1' || key === 'XT_HDMI_1') {
    return {
      title: 'Touchscreen Background',
      description: 'Background Video Only (UI Not Shown)',
      output: 'Bluefin · HDMI-1',
      contentLabel: null as string | null,
    };
  }
  return {
    title: 'Main Display',
    description: null as string | null,
    contentLabel: 'Now Playing' as string | null,
    output: 'LED · HDMI-2',
  };
}

export function LiveSyncPreviewModal({
  open,
  onClose,
  deviceId,
  deviceName,
  screenKey,
  fallbackTitle,
  fallbackThumbnail,
  deviceModel,
}: LiveSyncPreviewModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<PreviewClock | null>(null);
  const appliedRef = useRef<{ video: HTMLVideoElement; playing: boolean } | null>(null);
  const bufferedVideoRef = useRef<HTMLVideoElement | null>(null);
  const recoveryRef = useRef<{ video: HTMLVideoElement; at: number } | null>(null);
  const [clock, setClock] = useState<PreviewClock | null>(null);
  const [videoState, setVideoState] = useState<{ key: string; state: PreviewVideoState } | null>(null);
  const [techOpen, setTechOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => performance.now());
  const [muted, setMuted] = useState(true);
  const [htmlMeta, setHtmlMeta] = useState<{ key: string; duration: number | null } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  const { data, isLoading, isError, isFetching } = useDeviceLivePlayback(deviceId, {
    enabled: open && Boolean(deviceId),
    refetchInterval: open ? POLL_MS : false,
  });

  useEffect(() => {
    if (!open) {
      setClock(null);
      appliedRef.current = null;
      bufferedVideoRef.current = null;
      recoveryRef.current = null;
      setMuted(true);
      setHtmlMeta(null);
      setVideoState(null);
      setFullscreen(false);
      return;
    }
    setNowMs(performance.now());
    const id = window.setInterval(() => setNowMs(performance.now()), PREVIEW_TICK_MS);
    return () => window.clearInterval(id);
  }, [open]);

  const isHd = isHd226Device(deviceModel);
  const isXt = (deviceModel ?? '').toUpperCase() === 'XT2145';
  const screen = useMemo(() => {
    const screens = data?.screens ?? [];
    const exact = screens.find((entry) => entry.screenKey === screenKey) ?? null;
    if (!isHd) return exact;
    if (exact && exact.source !== 'HTML_UI') return exact;
    return (
      screens.find((entry) => entry.source === 'NATIVE_HDMI') ??
      screens.find((entry) => entry.isPlaying) ??
      exact ??
      screens[0] ??
      null
    );
  }, [data?.screens, screenKey, isHd]);

  const fileUrl = resolveStorageUrl(screen?.fileUrl) ?? screen?.fileUrl ?? null;
  const thumbnail =
    resolveStorageUrl(screen?.thumbnailUrl) ??
    screen?.thumbnailUrl ??
    fallbackThumbnail ??
    null;
  const mediaTitle = screen?.title || fallbackTitle || screenKey;
  const fresh = data?.isLive === true && !data.isStale && !isError;
  const isLive = Boolean(fresh && screen && fileUrl);
  const copy = resolvePreviewCopy(screenKey, screen?.source, deviceModel);
  const outputLabel = isHd
    ? HD226_OUTPUT_LABEL
    : screen?.output ||
      resolveScreenOutputLabel(screenKey, deviceModel) ||
      copy.output;
  const isHdmi1 =
    !isHd &&
    (screen?.source === 'HTML_UI' ||
      screenKey.toUpperCase() === 'SCREEN_1' ||
      screenKey.toUpperCase() === 'XT_HDMI_1');
  const previewSubheading = isXt
    ? `${deviceName} · ${isHdmi1 ? 'HDMI-1 (Background Only)' : 'HDMI-2 (Main Display)'}`
    : isHd
      ? `${deviceName} · ${HD226_OUTPUT_LABEL}`
      : `${deviceName} · ${outputLabel}`;
  const durationSec =
    screen?.durationMs != null && screen.durationMs > 0
      ? screen.durationMs / 1000
      : null;
  const mediaKey = JSON.stringify([
    deviceId, screen?.screenKey, screen?.mediaVersionId, screen?.requestId, screen?.path, fileUrl,
  ]);
  const touchState = data?.touchUi?.playbackState;
  const content = data?.touchUi?.currentContent;
  const loop = shouldLoopPreview({
    isHd,
    isXt,
    isBluefin: isHdmi1,
    slot: content?.slot,
    touchState,
    sameMedia: content?.mediaVersionId == null || content.mediaVersionId === screen?.mediaVersionId,
  });
  const ended = screen?.stage === 'ended';
  const knownDuration = durationSec ?? (htmlMeta?.key === mediaKey ? htmlMeta.duration : null);
  const shouldPlay = fresh && screen?.isPlaying === true && !ended;
  const clockReady = clock?.key === mediaKey;
  const shownSec = clockReady ? readPreviewClock(clock, nowMs) : 0;
  const previewState = videoState?.key === mediaKey ? videoState.state : 'loading';
  const playbackStatus = !screen ? 'Stopped'
    : !fresh ? 'Waiting for device'
    : ended ? 'Ended'
    : screen.isPlaying ? 'Playing' : 'Paused';
  const progress =
    knownDuration != null && knownDuration > 0
      ? Math.min(Math.max(shownSec, 0) / knownDuration, 1)
      : 0;
  const sampledAt = screen?.nativeUpdatedAt ?? data?.updatedAt;
  useEffect(() => {
    if (!open || !screen) {
      setClock(null);
      return;
    }
    const now = performance.now();
    const wallNow = Date.now();
    setClock((previous) => reconcilePreviewClock(previous, {
      key: mediaKey,
      positionMs: screen.positionMs,
      duration: knownDuration,
      loop,
      playing: screen.isPlaying,
      fresh,
      ended,
      sampledAt,
    }, now, wallNow));
  }, [open, screen, mediaKey, knownDuration, loop, fresh, ended, sampledAt]);

  useEffect(() => {
    clockRef.current = clock;
  }, [clock]);

  useEffect(() => {
    if (!open) {
      setTechOpen(false);
      return;
    }
    const onFullscreen = () => {
      setFullscreen(document.fullscreenElement === stageRef.current);
    };
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => document.removeEventListener('fullscreenchange', onFullscreen);
  }, [open]);

  useEffect(() => {
    const video = videoRef.current;
    if (!open || !video || !clockReady) return;
    const alreadyApplied = appliedRef.current;
    if (alreadyApplied?.video === video && alreadyApplied.playing === shouldPlay) return;

    let cancelled = false;
    const apply = () => {
      if (cancelled) return;
      const current = clockRef.current;
      // Reconcile the new device state before using its playhead on a transition.
      if (current?.key !== mediaKey || current.playing !== shouldPlay) return;
      const target = positionInClip(
        readPreviewClock(current, performance.now()),
        Number.isFinite(video.duration) ? video.duration : null,
        video.loop,
      );
      video.playbackRate = 1;
      bufferedVideoRef.current = null;
      if (Math.abs(video.currentTime - target) > 0.1) video.currentTime = target;
      appliedRef.current = { video, playing: shouldPlay };
      if (shouldPlay) {
        setVideoState({ key: mediaKey, state: 'loading' });
        void video.play().catch((error: unknown) => {
          if (!cancelled && !(error instanceof DOMException && error.name === 'AbortError')) {
            setVideoState({ key: mediaKey, state: 'error' });
          }
        });
      } else {
        video.pause();
      }
    };

    if (!shouldPlay) video.pause();
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) apply();
    else video.addEventListener('loadedmetadata', apply, { once: true });

    return () => {
      cancelled = true;
      video.removeEventListener('loadedmetadata', apply);
    };
  // Ordinary telemetry polls can adjust the clock but must never re-run a seek.
  }, [open, mediaKey, clockReady, clock?.playing, shouldPlay]);

  useEffect(() => {
    const video = videoRef.current;
    if (!open || !clockReady || !shouldPlay || !video || video.paused || video.ended ||
      video.seeking || video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ||
      previewState !== 'playing') return;
    const mediaDuration = Number.isFinite(video.duration) ? video.duration : null;
    const target = positionInClip(shownSec, mediaDuration, loop);
    const rate = previewPlaybackRate(previewDrift(target, video.currentTime, mediaDuration, loop));
    if (video.playbackRate !== rate) video.playbackRate = rate;
  }, [open, clockReady, shouldPlay, shownSec, loop, previewState]);

  const markBuffering = (video: HTMLVideoElement) => {
    if (shouldPlay && !video.seeking && !video.ended &&
      video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
      bufferedVideoRef.current = video;
      setVideoState({ key: mediaKey, state: 'buffering' });
    }
  };

  const handlePlaying = (video: HTMLVideoElement) => {
    setVideoState({ key: mediaKey, state: 'playing' });
    if (bufferedVideoRef.current !== video) return;
    bufferedVideoRef.current = null;
    if (!shouldPlay || video.seeking || clockRef.current?.key !== mediaKey) return;
    const now = performance.now();
    const lastRecovery = recoveryRef.current;
    if (lastRecovery?.video === video && now - lastRecovery.at < 20_000) return;
    const duration = Number.isFinite(video.duration) ? video.duration : null;
    const target = positionInClip(readPreviewClock(clockRef.current, now), duration, loop);
    if (canRealignAfterBuffering(target, video.currentTime, duration, loop, video.buffered)) {
      recoveryRef.current = { video, at: now };
      video.currentTime = target;
    }
  };

  const toggleMute = () => {
    const video = videoRef.current;
    const next = !muted;
    setMuted(next);
    if (!video) return;
    video.muted = next;
    if (!next) video.volume = 1;
  };

  const toggleFullscreen = () => {
    const stage = stageRef.current;
    if (!stage) return;
    if (document.fullscreenElement === stage) {
      void document.exitFullscreen();
      return;
    }
    void stage.requestFullscreen();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Live Sync Preview"
      description={previewSubheading}
      size="lg"
    >
      <ModalBody className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {isLive ? (
            <Badge variant="success">Live device telemetry</Badge>
          ) : (
            <Badge variant="warning">Waiting for device telemetry</Badge>
          )}
          {isFetching && !isLoading ? (
            <span className="text-caption text-content-muted">Refreshing…</span>
          ) : null}
          {data?.updatedAt ? (
            <span className="text-caption text-content-muted">
              Last device report{' '}
              {data.ageMs != null ? `${Math.max(0, Math.round(data.ageMs / 1000))}s` : '—'} ago
            </span>
          ) : null}
        </div>

        {copy.contentLabel ? (
          <p className="text-body-sm text-content-secondary">
            {copy.contentLabel}:{' '}
            <span className="font-medium text-content-primary">{mediaTitle}</span>
          </p>
        ) : (
          <div>
            <p className="text-body-sm font-medium text-content-primary">{copy.title}</p>
            {copy.description ? (
              <p className="text-caption text-content-secondary">{copy.description}</p>
            ) : null}
          </div>
        )}

        <div
          ref={stageRef}
          className="relative overflow-hidden rounded-lg border border-surface-border bg-black"
        >
          {isLoading ? (
            <div className="flex aspect-video items-center justify-center text-body-sm text-content-muted">
              Loading playhead…
            </div>
          ) : isError && !fileUrl ? (
            <div className="flex aspect-video items-center justify-center px-4 text-center text-body-sm text-content-muted">
              Could not load live playback for this device.
            </div>
          ) : fileUrl ? (
            <>
              <video
                ref={videoRef}
                key={mediaKey}
                src={fileUrl}
                className="video-no-overflow aspect-video w-full bg-black object-contain"
                disablePictureInPicture
                playsInline
                muted={muted}
                loop={loop}
                preload="auto"
                poster={thumbnail ?? undefined}
                onDurationChange={(event) => {
                  const duration = event.currentTarget.duration;
                  setHtmlMeta({ key: mediaKey, duration: Number.isFinite(duration) && duration > 0 ? duration : null });
                }}
                onPlaying={(event) => handlePlaying(event.currentTarget)}
                onWaiting={(event) => markBuffering(event.currentTarget)}
                onStalled={(event) => markBuffering(event.currentTarget)}
                onEnded={() => setVideoState({ key: mediaKey, state: 'ended' })}
                onError={() => setVideoState({ key: mediaKey, state: 'error' })}
              />
              {(previewState === 'error' || (shouldPlay && previewState !== 'playing')) && (
                <p role="status" className="pointer-events-none absolute inset-x-0 top-3 mx-auto w-fit rounded bg-black/75 px-3 py-1 text-xs text-white">
                  {previewState === 'error' ? 'Browser preview unavailable'
                    : previewState === 'buffering' ? 'Browser preview buffering'
                    : previewState === 'ended' ? 'Browser preview ended'
                    : 'Loading browser preview'}
                </p>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 pb-3 pt-10">
                <div
                  className="pointer-events-none h-1 overflow-hidden rounded-full bg-white/25"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress * 100)}
                  aria-label="Device playback position"
                >
                  <div
                    className="h-full rounded-full bg-white"
                    style={{ width: `${progress * 100}%` }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span className="pointer-events-none font-mono text-xs text-white">
                    {formatClock(shownSec)}
                    {knownDuration != null ? ` / ${formatClock(knownDuration)}` : ''}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="rounded p-1.5 text-white hover:bg-white/15"
                      onClick={toggleMute}
                      aria-label={muted ? 'Unmute preview' : 'Mute preview'}
                    >
                      {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      className="rounded p-1.5 text-white hover:bg-white/15"
                      onClick={toggleFullscreen}
                      aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
                    >
                      {fullscreen ? (
                        <Minimize className="h-4 w-4" />
                      ) : (
                        <Maximize className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex aspect-video flex-col items-center justify-center gap-4 px-6 text-center">
              {thumbnail ? (
                <img src={thumbnail} alt="" className="h-24 w-40 rounded object-cover opacity-80" />
              ) : null}
              <p className="text-body-sm text-content-muted">
                {data?.isLive && data.screens.length > 0
                  ? 'Not currently playing on this output.'
                  : 'No live playhead yet. Keep the device online and playing — telemetry updates about every 8 seconds.'}
              </p>
              <p className="text-caption text-content-secondary">{mediaTitle}</p>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-surface-border bg-surface-muted/40 px-4 py-3">
          <p className="text-caption font-medium uppercase tracking-wide text-content-muted">
            Primary playback
          </p>
          <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <dt className="text-caption text-content-secondary">Video title</dt>
              <dd className="truncate text-body-sm font-medium text-content-primary">
                {mediaTitle}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-content-secondary">Playback status</dt>
              <dd className="text-body-sm font-medium text-content-primary">{playbackStatus}</dd>
            </div>
            <div>
              <dt className="text-caption text-content-secondary">Device playback position</dt>
              <dd className="text-body-sm font-medium text-content-primary">
                {formatClock(shownSec)}
                {knownDuration != null ? ` / ${formatClock(knownDuration)}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-content-secondary">Output</dt>
              <dd className="text-body-sm font-medium text-content-primary">{outputLabel}</dd>
            </div>
            <div>
              <dt className="text-caption text-content-secondary">Resolution</dt>
              <dd className="text-body-sm font-medium text-content-primary">
                {formatPlaybackResolution(screen?.resolution, screen?.frameRate, isHd ? null : screen?.output)}
              </dd>
            </div>
            <div>
              <dt className="text-caption text-content-secondary">Playback source</dt>
              <dd className="text-body-sm font-medium text-content-primary">Local SD Card</dd>
            </div>
            {screen?.stage ? (
              <div>
                <dt className="text-caption text-content-secondary">Player stage</dt>
                <dd className="text-body-sm font-medium text-content-primary">{screen.stage}</dd>
              </div>
            ) : null}
          </dl>
          {knownDuration == null && screen ? (
            <p className="mt-2 text-caption text-content-muted">
              Duration not reported yet. Position may reflect elapsed playback time.
            </p>
          ) : null}
        </div>

        <div className="rounded-lg border border-surface-border">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left"
            onClick={() => setTechOpen((open) => !open)}
            aria-expanded={techOpen}
          >
            <span className="flex items-center gap-2 text-body-sm font-medium text-content-primary">
              {techOpen ? (
                <ChevronDown className="h-4 w-4 text-content-muted" />
              ) : (
                <ChevronRight className="h-4 w-4 text-content-muted" />
              )}
              Technical details
            </span>
          </button>
          {techOpen ? (
            <div className="space-y-1 border-t border-surface-border px-4 py-3 text-caption text-content-secondary">
              <p>
                Sync request ID:{' '}
                <span className="font-mono text-content-primary">
                  {screen?.requestId ?? '—'}
                </span>
              </p>
              <p className="truncate">
                Local media path:{' '}
                <span className="font-mono text-content-primary">{screen?.path ?? '—'}</span>
              </p>
              <p>
                Source:{' '}
                <span className="text-content-primary">{screen?.source ?? '—'}</span>
              </p>
              <p>
                Raw position sample:{' '}
                <span className="text-content-primary">
                  {screen ? `${Math.round(screen.positionMs / 1000)}s` : '—'}
                </span>
              </p>
            </div>
          ) : null}
        </div>
      </ModalBody>
    </Modal>
  );
}
