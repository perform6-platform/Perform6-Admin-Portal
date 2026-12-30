import { useEffect, useMemo, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { RefreshCw } from 'lucide-react';
import {
  Badge,
  Button,
  Dropdown,
  PageTitle,
  Table,
  type TableColumn,
} from '../components/ui';
import { useRetryDeviceMedia } from '../hooks/useDevices';
import { useSyncDeviceDetail, useSyncFleet } from '../hooks/useSyncFleet';
import { namedPlaylistDisplayLabel } from '../lib/contentCategoryGroups';
import { formatScheduleInstant } from '../lib/deviceSchedule';
import {
  formatCategoryShortLabel,
  formatDeploymentTypeLabel,
  formatEnumLabel,
} from '../lib/deploymentDisplay';
import type { RequiredMediaRow, SyncFleetDeviceRow, SyncFleetStatus } from '../types/sync';

const filterOptions = [
  { value: 'all', label: 'All devices' },
  { value: 'incomplete', label: 'Incomplete only' },
  { value: 'online', label: 'Online' },
  { value: 'offline', label: 'Offline' },
] as const;

function formatLastSync(iso: string | null): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Never';
  return formatDistanceToNow(date, { addSuffix: true });
}

function formatBytes(value: string | null | undefined): string {
  if (!value) return '—';
  const bytes = Number(value);
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function downloadPercent(
  bytesDownloaded: string | null | undefined,
  fileSize: string | null | undefined,
): number | null {
  const done = Number(bytesDownloaded);
  const total = Number(fileSize);
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

function deploymentLabel(device: SyncFleetDeviceRow): string {
  const dep = device.deployment;
  if (!dep) return '—';

  const typeLabel = dep.deploymentType
    ? formatDeploymentTypeLabel(dep.deploymentType)
    : '';

  // Fitness / Golf deployments keep content type · environment.
  if (dep.fieldCategory || dep.exerciseVariant) {
    return (
      [
        typeLabel,
        dep.fieldCategory ? formatEnumLabel(dep.fieldCategory) : '',
        dep.exerciseVariant ? formatEnumLabel(dep.exerciseVariant) : '',
      ]
        .filter(Boolean)
        .join(' · ') || '—'
    );
  }

  // Axis-free HD (Full Program 4-Zone): show category · zone like Step 2.
  const categoryLabel = formatCategoryShortLabel(
    dep.categoryName,
    dep.categorySlug,
  );
  const zoneLabel = dep.playlistKey
    ? namedPlaylistDisplayLabel({
        name: dep.playlistKey,
        playlistKey: dep.playlistKey,
      })
    : '';

  return (
    [
      typeLabel,
      categoryLabel !== '—' ? categoryLabel : '',
      zoneLabel,
    ]
      .filter(Boolean)
      .join(' · ') ||
    typeLabel ||
    '—'
  );
}

function windowLabel(device: SyncFleetDeviceRow): string {
  const cw = device.cacheWindow;
  if (cw?.inPrefetchLeadWindow && cw.nextWeekStart) {
    return `Prefetch → ${cw.nextWeekStart}`;
  }
  if (cw?.currentWeekStart) {
    return `Week of ${cw.currentWeekStart}`;
  }
  const from = cw?.rotationDayFrom;
  const to = cw?.rotationDayTo;
  if (from == null || to == null) return '—';
  return `Day ${from}–${to}`;
}

function prefetchLabel(device: SyncFleetDeviceRow): string {
  const ps = device.prefetchStatus;
  if (!ps) return '—';
  if (ps.nextWeek.downloading) {
    return `Next week ${ps.nextWeek.cached}/${ps.nextWeek.expected}`;
  }
  if (ps.currentWeek.complete) return 'Current week ready';
  return `Current ${ps.currentWeek.cached}/${ps.currentWeek.expected}`;
}

function PrefetchProgress({ device }: { device: SyncFleetDeviceRow }) {
  if (!device.expectedCount) return <>{prefetchLabel(device)}</>;
  const { playableBytes, totalBytes, remainingBytes } = device.transferTotals ?? {};
  const active = device.activeDownload;
  const stale = active?.updatedAt && Date.now() - Date.parse(active.updatedAt) > 30_000;
  const transferring = active?.phase !== 'REALIZING';
  return (
    <div className="min-w-40 space-y-1 text-sm">
      {device.prefetchStatus?.nextWeek.downloading && <div>{prefetchLabel(device)}</div>}
      <div>{device.cachedCount}/{device.expectedCount} playable · {Math.max(0, device.expectedCount - device.cachedCount)} remaining</div>
      {playableBytes != null && totalBytes != null && remainingBytes != null && (
        <div className="text-content-secondary">
          {formatBytes(String(playableBytes))} / {formatBytes(String(totalBytes))} verified
          {totalBytes > 0 ? ` (${Math.round(playableBytes / totalBytes * 100)}%)` : ''}
          {' · '}{formatBytes(String(remainingBytes))} remaining
        </div>
      )}
      {active && (
        <div className="text-content-secondary">
          {stale ? 'Last transfer report' : transferring ? 'Transferring' : 'Preparing for playback'}
          {' · '}{formatBytes(active.bytesDownloaded)} / {formatBytes(active.totalBytes)}
          {stale && active.updatedAt ? ` · ${formatLastSync(active.updatedAt)}` : ''}
        </div>
      )}
    </div>
  );
}

function statusBadgeVariant(
  status: SyncFleetStatus,
): 'success' | 'danger' | 'warning' | 'neutral' | 'brand' {
  switch (status) {
    case 'COMPLETE':
      return 'success';
    case 'FAILED':
      return 'danger';
    case 'DOWNLOADING':
    case 'SYNCING':
      return 'brand';
    default:
      return 'neutral';
  }
}

function mediaStatusVariant(status: RequiredMediaRow['downloadStatus']) {
  switch (status) {
    case 'CACHED':
      return 'success';
    case 'FAILED':
      return 'danger';
    case 'DOWNLOADING':
    case 'REALIZING':
      return 'brand';
    case 'QUEUED':
      return 'neutral';
    default:
      return 'warning';
  }
}

function mediaStatusLabel(status: RequiredMediaRow['downloadStatus']): string {
  if (status === 'REALIZING') return 'Processing for playback';
  if (status === 'CACHED') return 'CACHED';
  return status ?? 'MISSING';
}

function failureTitle(
  item: { mediaVersionId: string; title?: string | null },
  requiredMedia: RequiredMediaRow[],
): string {
  const fromApi = item.title?.trim();
  if (fromApi) return fromApi;
  const fromRequired = requiredMedia
    .find((row) => row.mediaVersionId === item.mediaVersionId)
    ?.title?.trim();
  if (fromRequired) return fromRequired;
  const shortId = item.mediaVersionId?.slice(0, 8);
  return shortId ? `Media ${shortId}` : 'Media';
}

/** Keep table rows fixed while downloads/heartbeats refresh fleet data. */
function compareSyncFleetRows(a: SyncFleetDeviceRow, b: SyncFleetDeviceRow): number {
  const labelA = (a.deviceName || a.serialNumber || a.deviceId || '').toLowerCase();
  const labelB = (b.deviceName || b.serialNumber || b.deviceId || '').toLowerCase();
  const byLabel = labelA.localeCompare(labelB, undefined, { sensitivity: 'base' });
  if (byLabel !== 0) return byLabel;
  return (a.deviceId || '').localeCompare(b.deviceId || '');
}

function ProgressBar({ percent, label }: { percent: number; label?: string }) {
  return (
    <div className="min-w-[7rem]">
      <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
        <div
          className="h-full rounded-full bg-brand-500 transition-[width]"
          style={{ width: `${percent}%` }}
        />
      </div>
      {label ? (
        <p className="mt-1 text-caption text-content-secondary">{label}</p>
      ) : (
        <p className="mt-1 text-caption text-content-secondary">{percent}%</p>
      )}
    </div>
  );
}

type RequiredMediaSortKey = 'title' | 'rotationDay' | 'fileSize' | 'downloadStatus' | 'progress';

const MEDIA_STATUS_RANK: Record<RequiredMediaRow['downloadStatus'], number> = {
  MISSING: 0,
  QUEUED: 1,
  DOWNLOADING: 2,
  REALIZING: 3,
  FAILED: 4,
  CACHED: 5,
};

function mediaProgressValue(row: RequiredMediaRow): number {
  if (row.downloadStatus === 'CACHED') return 100;
  if (row.downloadStatus === 'QUEUED') return 0;
  const pct = downloadPercent(row.bytesDownloaded, row.totalBytes ?? row.fileSize);
  if (row.downloadStatus === 'REALIZING') {
    return pct == null ? 99 : Math.min(99, pct);
  }
  return pct ?? -1;
}

function compareRequiredMedia(
  a: RequiredMediaRow,
  b: RequiredMediaRow,
  key: RequiredMediaSortKey,
  direction: 'asc' | 'desc',
): number {
  const factor = direction === 'asc' ? 1 : -1;
  let primary = 0;

  if (key === 'title') {
    primary = (a.title ?? '').localeCompare(b.title ?? '', undefined, { sensitivity: 'base' }) * factor;
  } else if (key === 'rotationDay') {
    if (a.rotationDay == null && b.rotationDay == null) primary = 0;
    else if (a.rotationDay == null) return 1;
    else if (b.rotationDay == null) return -1;
    else primary = (a.rotationDay - b.rotationDay) * factor;
  } else if (key === 'fileSize') {
    const sizeA = Number(a.fileSize);
    const sizeB = Number(b.fileSize);
    const left = Number.isFinite(sizeA) ? sizeA : -1;
    const right = Number.isFinite(sizeB) ? sizeB : -1;
    primary = (left - right) * factor;
  } else if (key === 'downloadStatus') {
    primary = (MEDIA_STATUS_RANK[a.downloadStatus] - MEDIA_STATUS_RANK[b.downloadStatus]) * factor;
  } else {
    primary = (mediaProgressValue(a) - mediaProgressValue(b)) * factor;
  }

  if (primary !== 0) return primary;
  const dayA = a.rotationDay ?? Number.POSITIVE_INFINITY;
  const dayB = b.rotationDay ?? Number.POSITIVE_INFINITY;
  if (dayA !== dayB) return dayA - dayB;
  return (a.title ?? '').localeCompare(b.title ?? '', undefined, { sensitivity: 'base' });
}

function sortRequiredMedia(
  rows: RequiredMediaRow[],
  sort: { key: RequiredMediaSortKey; direction: 'asc' | 'desc' },
): RequiredMediaRow[] {
  return [...rows].sort((a, b) => compareRequiredMedia(a, b, sort.key, sort.direction));
}

function DeviceDetailPanel({ deviceId }: { deviceId: string }) {
  const { data, isLoading, isError, refetch } = useSyncDeviceDetail(deviceId);
  const retryMedia = useRetryDeviceMedia();
  const [retryNote, setRetryNote] = useState<string | null>(null);
  const [mediaSort, setMediaSort] = useState<{
    key: RequiredMediaSortKey;
    direction: 'asc' | 'desc';
  }>({ key: 'rotationDay', direction: 'asc' });

  const requiredMedia = useMemo(
    () => sortRequiredMedia(data?.requiredMedia ?? [], mediaSort),
    [data?.requiredMedia, mediaSort],
  );

  function toggleMediaSort(key: RequiredMediaSortKey) {
    setMediaSort((current) =>
      current.key === key
        ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { key, direction: 'asc' },
    );
  }

  const detailIsForSelection = data?.device?.deviceId === deviceId;

  if (isLoading || (data?.device && !detailIsForSelection)) {
    return (
      <div className="rounded-xl border border-surface-border bg-surface p-6 text-sm text-content-secondary">
        Loading sync detail…
      </div>
    );
  }

  if (isError || !data?.device) {
    return (
      <div className="rounded-xl border border-surface-border bg-surface p-6 text-sm text-content-secondary">
        No sync detail available.
      </div>
    );
  }

  const device = data.device;
  const failedDownloads = data.failedDownloads ?? [];
  const needsRetry = requiredMedia.some(
    (row) => row.downloadStatus === 'FAILED' || row.downloadStatus === 'MISSING',
  );

  const queueMediaRetry = () => {
    retryMedia.mutate(deviceId, {
      onSuccess: () => {
        setRetryNote(
          'Media retry queued — player will re-download on next heartbeat (~60s).',
        );
        void refetch();
      },
      onError: () => {
        setRetryNote('Could not queue media retry.');
      },
    });
  };

  const activePct = downloadPercent(
    device.activeDownload?.bytesDownloaded,
    device.activeDownload?.totalBytes,
  );
  const activeTransfer = device.activeDownload;
  const transferStale = Boolean(activeTransfer?.updatedAt &&
    Date.now() - Date.parse(activeTransfer.updatedAt) > 30_000);
  const activeTitle = data?.requiredMedia.find(
    (row) => row.mediaVersionId === activeTransfer?.mediaVersionId,
  )?.title;
  const verifiedPercent = device.transferTotals?.totalBytes && device.transferTotals.playableBytes != null
    ? Math.round(device.transferTotals.playableBytes / device.transferTotals.totalBytes * 100)
    : device.progressPercent ?? 0;

  const mediaColumns: TableColumn<RequiredMediaRow>[] = [
    {
      key: 'title',
      header: 'Title',
      sortable: true,
      sortDirection: mediaSort.key === 'title' ? mediaSort.direction : null,
      onSort: () => toggleMediaSort('title'),
      render: (row) => row.title ?? row.mediaVersionId?.slice(0, 8) ?? '—',
    },
    {
      key: 'weekRole',
      header: 'Week',
      render: (row) => row.weekRole ?? 'current',
    },
    {
      key: 'rotationDay',
      header: 'Rotation Day',
      sortable: true,
      sortDirection: mediaSort.key === 'rotationDay' ? mediaSort.direction : null,
      onSort: () => toggleMediaSort('rotationDay'),
      render: (row) => row.scheduledToday ? 'Today' : row.rotationDay != null ? `Day ${row.rotationDay}` : '—',
    },
    {
      key: 'fileSize',
      header: 'Size',
      sortable: true,
      sortDirection: mediaSort.key === 'fileSize' ? mediaSort.direction : null,
      onSort: () => toggleMediaSort('fileSize'),
      render: (row) => formatBytes(row.fileSize),
    },
    {
      key: 'downloadStatus',
      header: 'Status',
      sortable: true,
      sortDirection: mediaSort.key === 'downloadStatus' ? mediaSort.direction : null,
      onSort: () => toggleMediaSort('downloadStatus'),
      render: (row) => (
        <Badge variant={mediaStatusVariant(row.downloadStatus)}>
          {mediaStatusLabel(row.downloadStatus)}
        </Badge>
      ),
    },
    {
      key: 'progress',
      header: 'Progress',
      sortable: true,
      sortDirection: mediaSort.key === 'progress' ? mediaSort.direction : null,
      onSort: () => toggleMediaSort('progress'),
      render: (row) => {
        if (row.downloadStatus === 'CACHED') {
          return <ProgressBar percent={100} label="Playable" />;
        }
        if (row.downloadStatus === 'QUEUED') {
          return <ProgressBar percent={0} label="Waiting…" />;
        }

        const sizeForPct = row.totalBytes ?? row.fileSize;
        const pct = downloadPercent(row.bytesDownloaded, sizeForPct);

        if (row.downloadStatus === 'REALIZING') {
          const realizingPct = pct == null ? 99 : Math.min(99, pct);
          return (
            <ProgressBar
              percent={realizingPct}
              label="Processing for playback"
            />
          );
        }

        if (row.downloadStatus === 'DOWNLOADING') {
          if (pct == null || Number(row.bytesDownloaded) <= 0) {
            return (
              <ProgressBar percent={0} label="Downloading…" />
            );
          }
          return (
            <ProgressBar
              percent={pct}
              label={`${pct}% · ${formatBytes(row.bytesDownloaded)} / ${formatBytes(sizeForPct)}`}
            />
          );
        }

        if (row.downloadStatus === 'FAILED' || row.downloadStatus === 'MISSING') {
          return (
            <span className="text-caption text-content-muted">
              {row.downloadStatus === 'FAILED' ? 'Failed' : 'Not cached'}
            </span>
          );
        }

        if (pct == null) {
          return (
            <span className="text-caption text-content-muted">
              {formatBytes(row.bytesDownloaded)}
            </span>
          );
        }
        return (
          <ProgressBar
            percent={pct}
            label={`${pct}% · ${formatBytes(row.bytesDownloaded)} / ${formatBytes(sizeForPct)}`}
          />
        );
      },
    },
    {
      key: 'errorMessage',
      header: 'Error',
      render: (row) => row.errorMessage ?? '—',
    },
    {
      key: 'retry',
      header: '',
      render: (row) => {
        if (row.downloadStatus !== 'FAILED' && row.downloadStatus !== 'MISSING') {
          return null;
        }
        return (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={retryMedia.isPending || !device.isOnline}
            onClick={queueMediaRetry}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-4 rounded-xl border border-surface-border bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-content-primary">
            {device.deviceName ?? device.serialNumber ?? device.deviceId}
          </h2>
          <p className="text-sm text-content-secondary">{deploymentLabel(device)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={statusBadgeVariant(device.status)}>{device.status ?? 'IDLE'}</Badge>
          {needsRetry ? (
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={retryMedia.isPending || !device.isOnline}
              onClick={queueMediaRetry}
            >
              <RefreshCw className="h-4 w-4" />
              {retryMedia.isPending ? 'Queuing…' : 'Retry media download'}
            </Button>
          ) : null}
        </div>
      </div>

      {retryNote ? <p className="text-sm text-content-secondary">{retryNote}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-lg bg-surface-muted p-4">
          <p className="text-caption text-content-secondary">Playable</p>
          <p className="text-lg font-semibold">
            {device.cachedCount ?? 0}/{device.expectedCount ?? 0} ({device.progressPercent ?? 0}
            %)
          </p>
          <div className="mt-2">
            <ProgressBar percent={verifiedPercent} label={`${verifiedPercent}% verified`} />
          </div>
        </div>
        <div className="rounded-lg bg-surface-muted p-4">
          <p className="text-caption text-content-secondary">Rotation</p>
          <p className="text-lg font-semibold">
            {device.rotationDay != null ? `Day ${device.rotationDay}` : '—'}
          </p>
        </div>
        <div className="rounded-lg bg-surface-muted p-4">
          <p className="text-caption text-content-secondary">Window</p>
          <p className="text-lg font-semibold">{windowLabel(device)}</p>
        </div>
        <div className="rounded-lg bg-surface-muted p-4">
          <p className="text-caption text-content-secondary">Prefetch</p>
          <PrefetchProgress device={device} />
        </div>
        <div className="rounded-lg bg-surface-muted p-4">
          <p className="text-caption text-content-secondary">Last sync</p>
          <p className="text-lg font-semibold">{formatLastSync(device.lastSyncAt)}</p>
        </div>
      </div>

      {device.prefetchStatus?.previousWeekHeld && (
        <p className="text-body-sm text-content-secondary">
          Previous week is held on device until the next week finishes downloading.
        </p>
      )}

      <dl className="grid gap-3 rounded-lg bg-surface-muted p-4 sm:grid-cols-2">
        <div>
          <dt className="text-caption text-content-secondary">Last verified offline window</dt>
          <dd>
            {device.confirmedCoverage
              ? `${formatScheduleInstant(device.confirmedCoverage.startsAt, device.scheduleTimeZone)} to ${formatScheduleInstant(device.confirmedCoverage.expiresAt, device.scheduleTimeZone)}`
              : 'Awaiting a verified full sync'}
          </dd>
        </div>
        <div>
          <dt className="text-caption text-content-secondary">
            {device.downloadWindowOpenedAt ? 'Download window opened' : 'Next scheduled download'}
          </dt>
          <dd>
            {formatScheduleInstant(device.nextDownloadAt ?? device.downloadWindowOpenedAt, device.scheduleTimeZone) ?? 'No deadline available'}
          </dd>
        </div>
      </dl>

      {device.activeDownload?.mediaVersionId && (
        <div className="rounded-lg border border-brand-200 bg-brand-50 p-4 text-sm dark:border-brand-600/30 dark:bg-brand-600/10">
          <p>
            {transferStale ? 'Last transfer report ' : device.activeDownload.phase === 'REALIZING'
              ? 'Processing for playback '
              : 'Downloading '}
            <span className="font-mono text-xs">
              {activeTitle ?? `${device.activeDownload.mediaVersionId.slice(0, 8)}…`}
            </span>
            {device.activeDownload.updatedAt
              ? ` · reported ${formatLastSync(device.activeDownload.updatedAt)}`
              : ''}
            {' · '}
            {formatBytes(device.activeDownload.bytesDownloaded)}
            {device.activeDownload.totalBytes
              ? ` / ${formatBytes(device.activeDownload.totalBytes)}`
              : ''}
            {activePct != null
            ? ` · ${
                device.activeDownload.phase === 'REALIZING'
                  ? Math.min(99, activePct)
                  : activePct
              }%`
            : ''}
          </p>
          {activePct != null ? (
            <div className="mt-3">
              <ProgressBar
                percent={
                  device.activeDownload.phase === 'REALIZING'
                    ? Math.min(99, activePct)
                    : activePct
                }
              />
            </div>
          ) : (
            <p className="mt-1 text-caption text-content-secondary">
              {device.activeDownload.phase === 'REALIZING'
                ? 'Processing for playback…'
                : device.activeDownload.phase === 'START'
                  ? 'Starting transfer…'
                  : 'Transfer in progress…'}
            </p>
          )}
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold text-content-primary">
          Required media (playable files + weekly prefetch)
        </h3>
        <p className="mb-2 text-caption text-content-secondary">
          CACHED means a verified playable file. Staged pool objects stay in Processing for
          playback until realization finishes.
        </p>
        <Table
          columns={mediaColumns}
          data={requiredMedia}
          rowKey={(row) => row.mediaVersionId}
          emptyMessage="No media in cache window."
        />
      </div>

      {failedDownloads.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold text-content-primary">Recent failures</h3>
          <p className="mb-2 text-caption text-content-secondary">
            Use <span className="font-medium">Retry media download</span> to queue a media-only
            sync (no OTA). Status refreshes while items are Missing or Failed.
          </p>
          <ul className="space-y-2 text-sm text-content-secondary">
            {failedDownloads.slice(0, 5).map((item) => {
              const title = failureTitle(item, requiredMedia);
              const context = [item.program, item.category]
                .filter((value, index, list) => Boolean(value) && list.indexOf(value) === index)
                .join(' · ');
              return (
                <li
                  key={`${item.syncJobId}-${item.mediaVersionId}-${item.createdAt}`}
                  className="rounded-lg border border-danger/20 bg-danger/5 p-2"
                >
                  <div className="font-medium text-content-primary">{title}</div>
                  {context ? (
                    <div className="mt-0.5 text-caption text-content-secondary">{context}</div>
                  ) : null}
                  <div className="mt-0.5 font-mono text-xs text-content-muted">
                    {item.mediaVersionId?.slice(0, 8)}…
                  </div>
                  {item.errorMessage ? (
                    <div className="mt-1 text-caption text-danger">{item.errorMessage}</div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {needsRetry && (
        <p className="text-caption text-content-muted">
          Missing/Failed rows clear after the device finishes download and reports success
          (auto-refresh every few seconds).
        </p>
      )}
    </div>
  );
}

export default function ContentSyncing() {
  const [filter, setFilter] = useState<(typeof filterOptions)[number]['value']>('all');
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const { data, isLoading, isError, refetch } = useSyncFleet();

  const devices = useMemo(() => {
    const rows = data?.devices ?? [];
    return [...rows].sort(compareSyncFleetRows);
  }, [data?.devices]);

  const filteredDevices = useMemo(() => {
    if (filter === 'incomplete') {
      return devices.filter((d) => d.expectedCount > 0 && d.progressPercent < 100);
    }
    if (filter === 'online') return devices.filter((d) => d.isOnline);
    if (filter === 'offline') return devices.filter((d) => !d.isOnline);
    return devices;
  }, [devices, filter]);

  // Pin selection once — do not keep following filteredDevices[0] on each poll.
  useEffect(() => {
    if (selectedDeviceId) return;
    const first = filteredDevices[0] ?? devices[0];
    if (first?.deviceId) setSelectedDeviceId(first.deviceId);
  }, [selectedDeviceId, filteredDevices, devices]);

  // Resolve selection from the full fleet so filter/refetch order cannot swap the detail panel.
  const selectedDevice = useMemo(() => {
    if (!selectedDeviceId) return null;
    return devices.find((d) => d.deviceId === selectedDeviceId) ?? null;
  }, [devices, selectedDeviceId]);

  async function handleManualRefresh() {
    setIsManualRefreshing(true);
    try {
      await refetch();
    } finally {
      setIsManualRefreshing(false);
    }
  }

  const columns: TableColumn<SyncFleetDeviceRow>[] = [
    {
      key: 'deviceName',
      header: 'Device',
      render: (row) => (
        <div>
          <span className="font-medium text-content-primary">
            {row.deviceName?.trim() ||
              row.serialNumber ||
              row.deviceId?.slice(0, 8) ||
              '—'}
          </span>
          {row.deviceName?.trim() && row.serialNumber ? (
            <div className="text-caption text-content-muted">{row.serialNumber}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <div className="flex items-center gap-2">
          <Badge variant={row.isOnline ? 'success' : 'danger'}>
            {row.isOnline ? 'Online' : 'Offline'}
          </Badge>
          <Badge variant={statusBadgeVariant(row.status)}>{row.status}</Badge>
        </div>
      ),
    },
    {
      key: 'lastSyncAt',
      header: 'Last Sync',
      render: (row) => formatLastSync(row.lastSyncAt),
    },
    { key: 'deployment', header: 'Deployment', render: (row) => deploymentLabel(row) },
    {
      key: 'rotationDay',
      header: 'Rotation Day',
      render: (row) => (row.rotationDay != null ? `Day ${row.rotationDay}` : '—'),
    },
    { key: 'cacheWindow', header: 'Window', render: (row) => windowLabel(row) },
    {
      key: 'prefetch',
      header: 'Prefetch',
      render: (row) => <PrefetchProgress device={row} />,
    },
    {
      key: 'synced',
      header: 'Playable',
      render: (row) => `${row.cachedCount}/${row.expectedCount}`,
    },
    {
      key: 'progressPercent',
      header: 'Progress',
      render: (row) => (
        <ProgressBar
          percent={row.progressPercent ?? 0}
          label={`${row.progressPercent ?? 0}%`}
        />
      ),
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <PageTitle>Content Syncing</PageTitle>
          {data?.summary && (
            <p className="mt-1 text-sm text-content-secondary">
              {data.summary.complete} complete · {data.summary.incomplete} incomplete ·{' '}
              {data.summary.downloading} downloading
            </p>
          )}
        </div>

        <div className="flex w-full flex-nowrap items-center gap-3 lg:w-auto">
          <Dropdown
            options={[...filterOptions]}
            value={filter}
            onChange={(value) => setFilter(value as (typeof filterOptions)[number]['value'])}
            fullWidth
            className="min-w-0 flex-1 lg:w-auto lg:flex-none lg:[&>button]:w-auto lg:[&>button]:min-w-[160px]"
          />
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={isManualRefreshing}
            className="shrink-0 rounded-lg border border-surface-border px-4 py-2 text-sm text-content-secondary hover:bg-surface-muted disabled:opacity-70"
          >
            {isManualRefreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      <Table
        columns={columns}
        data={filteredDevices}
        emptyMessage={
          isLoading
            ? 'Loading fleet sync status…'
            : isError
              ? 'Failed to load sync fleet.'
              : 'No devices found.'
        }
        onRowClick={(row) => setSelectedDeviceId(row.deviceId)}
        selectedRowKey={selectedDevice?.deviceId}
        rowKey={(row) => row.deviceId}
      />

      {selectedDevice && <DeviceDetailPanel deviceId={selectedDevice.deviceId} />}
    </div>
  );
}
