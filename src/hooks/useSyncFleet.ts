import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '../lib/queryKeys';
import { getSyncDeviceDetail, getSyncFleet } from '../services/sync.api';

export function useSyncFleet() {
  return useQuery({
    queryKey: queryKeys.sync.fleet,
    queryFn: getSyncFleet,
    // Keep previous rows visible while polling so the table does not flash/reorder.
    placeholderData: (previous) => previous,
    refetchInterval: (query) => {
      const devices = query.state.data?.devices ?? [];
      const hasIncomplete = devices.some(
        (device) =>
          device.expectedCount > 0 &&
          (device.progressPercent < 100 ||
            device.status === 'DOWNLOADING' ||
            device.status === 'FAILED' ||
            device.status === 'SYNCING'),
      );
      return hasIncomplete ? 3_000 : 20_000;
    },
  });
}

export function useSyncDeviceDetail(deviceId: string | null) {
  return useQuery({
    queryKey: queryKeys.sync.deviceDetail(deviceId ?? ''),
    queryFn: () => getSyncDeviceDetail(deviceId!),
    enabled: Boolean(deviceId),
    // Keep this device's rows during its own refresh. A different device must
    // not reuse the previous selection's progress.
    placeholderData: (previous, previousQuery) => {
      const previousId = previousQuery?.queryKey?.[2];
      if (previousId !== deviceId) return undefined;
      return previous;
    },
    refetchInterval: (query) => {
      const rows = query.state.data?.requiredMedia ?? [];
      const unsettled = rows.some(
        (row) =>
          row.downloadStatus === 'MISSING' ||
          row.downloadStatus === 'FAILED' ||
          row.downloadStatus === 'DOWNLOADING' ||
          row.downloadStatus === 'REALIZING' ||
          row.downloadStatus === 'QUEUED',
      );
      return unsettled ? 2_000 : 15_000;
    },
  });
}
