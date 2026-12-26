import { useEffect, useState } from 'react';
import { Download, Link2, Link2Off, Ban, RotateCcw, MemoryStick } from 'lucide-react';
import type { Device } from '../../constants/devices';
import { useToast } from '../../context/ToastContext';
import {
  useAllowDeviceCardRecovery,
  useAttachDevice,
  useCancelDeviceCardRecovery,
  useDeviceCardRecovery,
  useDisableDevice,
  useDisconnectDevice,
  useRestoreDevice,
  useUpdateDeviceFacility,
} from '../../hooks/useDevices';
import { cn } from '../../lib/cn';
import {
  CARD_RECOVERY_REVOKE_WARNING,
  CARD_RECOVERY_SUCCESS_VISIBLE_MS,
  cardRecoveryDisplayStatus,
  cardRecoveryStatusDetail,
  cardRecoveryStatusHeadline,
  normalizeCardRecoveryStatus,
} from '../../lib/cardRecoveryStatus';
import { formatScheduleInstant } from '../../lib/deviceSchedule';
import { formatScheduleTimeZoneLabel } from '../../lib/facilityLocation';
import { formatDeviceContentAxes } from '../../lib/deploymentDisplay';
import { getDeviceScheduleExportFilename } from '../../lib/exportRotationSchedule';
import { exportScheduleTableCsv } from '../../lib/scheduleTable';
import { getApiErrorMessage } from '../../services/axios';
import { getDeploymentScheduleTable } from '../../services/deployments.api';
import { AttachDeviceModal } from './AttachDeviceModal';
import { BrightSignDeviceImage } from './BrightSignDeviceImage';
import { EditFacilityModal } from './EditFacilityModal';
import { DeviceRemoteOps } from '../device-monitoring/DeviceRemoteOps';
import { DeviceStoragePanel } from '../device-monitoring/DeviceStoragePanel';
import { Badge, Button, Card, CardTitle, ConfirmModal } from '../ui';

function formatStorageShort(raw: string | null | undefined): string {
  if (raw == null || raw === '') return '—';
  const bytes = Number(raw);
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
interface DeviceDetailsPanelProps {
  device: Device | null;
  className?: string;
}

interface DetailRowProps {
  label: string;
  value: string;
}

function DetailRow({ label, value }: DetailRowProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
      <span className="shrink-0 text-body-sm text-content-secondary">{label}</span>
      <span className="min-w-0 max-w-full break-words text-right text-body-sm text-content-primary">
        {value}
      </span>
    </div>
  );
}

export function DeviceDetailsPanel({ device, className }: DeviceDetailsPanelProps) {
  const { showToast } = useToast();
  const { mutateAsync: disconnect, isPending: isDisconnecting } = useDisconnectDevice();
  const { mutateAsync: disable, isPending: isDisabling } = useDisableDevice();
  const { mutateAsync: attach, isPending: isAttaching } = useAttachDevice();
  const { mutateAsync: restore, isPending: isRestoring } = useRestoreDevice();
  const { mutateAsync: updateFacility, isPending: isSavingFacility } = useUpdateDeviceFacility();
  const { mutateAsync: allowCardRecovery, isPending: isAllowingRecovery } =
    useAllowDeviceCardRecovery();
  const { mutateAsync: cancelCardRecovery, isPending: isCancellingRecovery } =
    useCancelDeviceCardRecovery();

  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disableOpen, setDisableOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [facilityOpen, setFacilityOpen] = useState(false);
  const [cardRecoveryOpen, setCardRecoveryOpen] = useState(false);
  const [isExportingSchedule, setIsExportingSchedule] = useState(false);
  const [recoveryNowMs, setRecoveryNowMs] = useState(() => Date.now());

  const registeredDeviceId = device?.deviceId ?? null;
  const isRegistered =
    device?.inventoryState === 'registered' && Boolean(registeredDeviceId);
  const isDisabled = device?.activationStatus === 'DISABLED';
  const canUseCardRecovery = Boolean(isRegistered && registeredDeviceId && !isDisabled);

  const {
    data: cardRecovery,
    error: cardRecoveryError,
    isError: isCardRecoveryError,
  } = useDeviceCardRecovery(registeredDeviceId, {
    enabled: canUseCardRecovery,
  });

  useEffect(() => {
    if (cardRecovery?.state !== 'used' || !cardRecovery.usedAt) return;
    const usedAtMs = Date.parse(cardRecovery.usedAt);
    if (Number.isNaN(usedAtMs)) return;
    const remainingMs = usedAtMs + CARD_RECOVERY_SUCCESS_VISIBLE_MS - Date.now();
    if (remainingMs <= 0) {
      setRecoveryNowMs(Date.now());
      return;
    }
    const timer = window.setTimeout(() => setRecoveryNowMs(Date.now()), remainingMs);
    return () => window.clearTimeout(timer);
  }, [cardRecovery?.state, cardRecovery?.usedAt]);

  if (!device) {
    return (
      <Card className={cn('flex min-h-[320px] items-center justify-center p-6', className)}>
        <p className="text-center text-body-sm text-content-muted">Select a device to view details</p>
      </Card>
    );
  }

  const needsRepair = device.pairingStatus === 'EXPIRED' && Boolean(registeredDeviceId);
  const isAttached = Boolean(device.deploymentId);
  const canDisconnect = isRegistered && isAttached && !isDisabled && !needsRepair;
  const canDisable = isRegistered && !isAttached && !isDisabled && !needsRepair;
  const canAttach = isRegistered && !isAttached && !isDisabled && !needsRepair;
  const canRestore = Boolean(registeredDeviceId) && (isDisabled || needsRepair);
  const axes = formatDeviceContentAxes(device);
  const recoveryStatus = cardRecoveryDisplayStatus(
    normalizeCardRecoveryStatus(
      cardRecovery,
      isCardRecoveryError
        ? getApiErrorMessage(cardRecoveryError, 'Could not load card recovery status')
        : null,
    ),
    recoveryNowMs,
  );
  const recoveryAllowed = recoveryStatus.state === 'allowed';
  const recoveryExpiresLabel = (() => {
    if (!recoveryStatus.expiresAt) return null;
    const zoned = formatScheduleInstant(
      recoveryStatus.expiresAt,
      device.scheduleTimeZone ?? device.timezone,
    );
    if (zoned) return zoned;
    const date = new Date(recoveryStatus.expiresAt);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleString();
  })();
  const recoveryHeadline = cardRecoveryStatusHeadline(recoveryStatus);
  const recoveryDetail = cardRecoveryStatusDetail(recoveryStatus, recoveryExpiresLabel);

  async function handleExportSchedule() {
    const deploymentId = device!.deploymentId;
    const rotationStartDate =
      device!.effectiveRotationStartDate ?? device!.rotationStartDate ?? null;
    if (!deploymentId || !rotationStartDate) {
      showToast({
        title: 'Schedule unavailable',
        message: 'Attach this device to a deployment with a rotation start date to export.',
        variant: 'error',
      });
      return;
    }
    setIsExportingSchedule(true);
    try {
      const table = await getDeploymentScheduleTable(deploymentId, {
        rotationStartDate,
      });
      exportScheduleTableCsv(table, getDeviceScheduleExportFilename(device!.name));
      showToast({
        title: 'Schedule exported',
        message: 'Downloaded the same schedule-table CSV used on the Schedule page.',
        variant: 'success',
      });
    } catch (error) {
      showToast({
        title: getApiErrorMessage(error, 'Failed to export schedule'),
        variant: 'error',
      });
    } finally {
      setIsExportingSchedule(false);
    }
  }

  async function handleDisconnect() {
    if (!registeredDeviceId) return;
    try {
      const result = await disconnect(registeredDeviceId);
      const reservedLabel = result.reservedScreenKey
        ? result.reservedScreenKey.replace('SCREEN_', 'Screen ')
        : null;
      showToast({
        title: 'Device disconnected',
        message: reservedLabel
          ? `Unlinked. ${reservedLabel} reserved. SD media clears and playback stops on next heartbeat; Attach restores content.`
          : 'Unlinked. SD media clears and playback stops on next heartbeat; Attach restores content. Token kept.',
        variant: 'success',
      });
    } catch (error) {
      showToast({
        title: getApiErrorMessage(error, 'Failed to disconnect device'),
        variant: 'error',
      });
    }
  }

  async function handleDisable() {
    if (!registeredDeviceId) return;
    try {
      await disable(registeredDeviceId);
      showToast({
        title: 'Device disabled',
        message:
          'Auth revoked. Online players reboot within ~60s and show a new pairing code. If offline, power-cycle the unit, then Restore → claim → register → attach.',
        variant: 'success',
      });
    } catch (error) {
      showToast({
        title: getApiErrorMessage(error, 'Failed to disable device'),
        variant: 'error',
      });
    }
  }

  async function handleRestore() {
    if (!registeredDeviceId) return;
    try {
      await restore(registeredDeviceId);
      showToast({
        title: 'Device restored for re-pair',
        message:
          'Player will reboot within ~60s if online (clears local token). Then claim the new code → register → attach. If it stays stuck, power-cycle the player.',
        variant: 'success',
      });
    } catch (error) {
      showToast({
        title: getApiErrorMessage(error, 'Failed to restore device'),
        variant: 'error',
      });
    }
  }

  async function handleAttach(deploymentId: string) {
    if (!registeredDeviceId) return;
    try {
      const result = await attach({ deviceId: registeredDeviceId, deploymentId });
      setAttachOpen(false);
      const restoredLabel = result.restoredScreenKey
        ? result.restoredScreenKey.replace('SCREEN_', 'Screen ')
        : null;
      showToast({
        title: 'Device attached',
        message: restoredLabel
          ? `Restored to ${restoredLabel}${
              result.deploymentName ? ` on ${result.deploymentName}` : ''
            }.`
          : result.deploymentName
            ? `Connected to ${result.deploymentName}.`
            : 'Connected to deployment.',
        variant: 'success',
      });
    } catch (error) {
      showToast({
        title: getApiErrorMessage(error, 'Failed to attach device'),
        variant: 'error',
      });
    }
  }

  async function handleAllowCardRecovery() {
    if (!registeredDeviceId) return;
    try {
      const result = await allowCardRecovery(registeredDeviceId);
      setCardRecoveryOpen(false);
      const until = new Date(result.expiresAt).toLocaleString();
      showToast({
        title: 'Card recovery allowed',
        message: `Insert the new startup card and reboot within 15 minutes (until ${until}). ${CARD_RECOVERY_REVOKE_WARNING}`,
        variant: 'success',
      });
    } catch (error) {
      showToast({
        title: getApiErrorMessage(error, 'Failed to allow card recovery'),
        variant: 'error',
      });
    }
  }

  async function handleCancelCardRecovery() {
    if (!registeredDeviceId) return;
    try {
      await cancelCardRecovery(registeredDeviceId);
      showToast({
        title: 'Card recovery cancelled',
        message: 'A blank card can no longer obtain a token until you allow recovery again.',
        variant: 'success',
      });
    } catch (error) {
      showToast({
        title: getApiErrorMessage(error, 'Failed to cancel card recovery'),
        variant: 'error',
      });
    }
  }

  async function handleFacilitySave(payload: {
    ownerName: string;
    ownerEmail: string;
    ownerPhone: string | null;
    smsAlertsEnabled: boolean;
    facilityAddress: string;
    facilityCity: string;
    facilityState: string;
    facilityZip: string;
    timezone: string;
  }) {
    if (!registeredDeviceId) return;
    try {
      await updateFacility({ deviceId: registeredDeviceId, payload });
      setFacilityOpen(false);
      showToast({
        title: 'Facility updated',
        message: 'Contact, address, and timezone saved for this device.',
        variant: 'success',
      });
    } catch (error) {
      showToast({
        title: getApiErrorMessage(error, 'Failed to update facility'),
        variant: 'error',
      });
    }
  }

  return (
    <Card className={cn('p-6', className)}>
      <CardTitle className="mb-4">Device Details</CardTitle>

      <div className="mb-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="truncate text-lg font-semibold text-content-primary">{device.name}</h3>
          <p className="mt-0.5 text-body-sm text-content-secondary">
            {axes.summary !== '—' ? axes.summary : device.location}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant={device.status === 'online' ? 'success' : 'danger'}>
            {device.status === 'online' ? 'Online' : 'Offline'}
          </Badge>
          {device.sdPresent === true && (
            <Badge variant="success">SD card: Present</Badge>
          )}
          {device.sdPresent === false && (
            <Badge variant="warning">SD card: Missing</Badge>
          )}
          {isDisabled && <Badge variant="warning">Disabled</Badge>}
          {isRegistered && !isDisabled && !isAttached && (
            <Badge variant="neutral">Disconnected</Badge>
          )}
        </div>
      </div>
      {device.status === 'offline' && isRegistered ? (
        <p className="mb-4 text-caption text-content-muted">
          Offline means no heartbeat/sync in the last 5 minutes — fleet state can still be Registered.
          SD card status is the last report before the player went quiet.
        </p>
      ) : null}

      <div className="mb-2 rounded-lg bg-surface-muted/80 px-4 py-4 dark:bg-[var(--color-surface-muted)]">
        <BrightSignDeviceImage />
        <p className="mt-1 text-center text-body-sm text-content-primary">{device.model}</p>
      </div>

      <div className="divide-y divide-surface-border border-y border-surface-border">
        <DetailRow label="Serial Number" value={device.serialNumber} />
        <DetailRow label="Model" value={device.model} />
        <DetailRow label="Firmware" value={device.firmware} />
        <DetailRow
          label="Startup Version"
          value={device.startupVersion?.trim() || '—'}
        />
        <DetailRow
          label="LAN IP"
          value={device.ipAddress?.trim() || '—'}
        />
        <DetailRow
          label="MAC"
          value={device.macAddress?.trim() || '—'}
        />
        <DetailRow label="Location" value={device.location} />
        <DetailRow label="Contact Name" value={device.ownerName?.trim() || '—'} />
        <DetailRow label="Contact Email" value={device.ownerEmail?.trim() || '—'} />
        <DetailRow label="Contact Phone" value={device.ownerPhone?.trim() || '—'} />
        <DetailRow
          label="SMS Alerts"
          value={device.smsAlertsEnabled ? 'Enabled' : 'Off'}
        />
        <DetailRow
          label="Facility Address"
          value={
            [
              device.facilityAddress,
              [device.facilityCity, device.facilityState].filter(Boolean).join(', '),
              device.facilityZip,
            ]
              .map((part) => part?.trim())
              .filter(Boolean)
              .join(' · ') || device.siteAddress?.trim() || '—'
          }
        />
        <DetailRow
          label={axes.isAxisFree ? 'Content' : 'Field'}
          value={axes.fieldLabel}
        />
        <DetailRow
          label={axes.isAxisFree ? 'Program' : 'Variant'}
          value={axes.variantLabel}
        />
        <DetailRow
          label="Fleet State"
          value={
            device.inventoryState === 'registered'
              ? 'Registered'
              : device.inventoryState === 'claimed'
                ? 'Claimed'
                : 'Pending'
          }
        />
        {device.pairingCode ? <DetailRow label="Pairing Code" value={device.pairingCode} /> : null}
        <DetailRow
          label="Schedule timezone"
          value={formatScheduleTimeZoneLabel(device.scheduleTimeZone ?? device.timezone ?? 'UTC')}
        />
        {device.scheduleTimeZone && device.nextRotationAt ? (
          <DetailRow
            label="Next rotation"
            value={
              formatScheduleInstant(device.nextRotationAt, device.scheduleTimeZone) ??
              '12:00 AM local'
            }
          />
        ) : null}
        <DetailRow label="Last Seen" value={device.lastSync} />
        <DetailRow label="Last Boot" value={device.lastBoot?.trim() || '—'} />
        <DetailRow
          label="SD card"
          value={
            device.sdPresent === true
              ? 'Present'
              : device.sdPresent === false
                ? 'Missing'
                : 'Unknown'
          }
        />
        {device.sdEventAt ? (
          <DetailRow
            label="SD last event"
            value={new Date(device.sdEventAt).toLocaleString()}
          />
        ) : null}
        <DetailRow label="Current Day" value={device.currentDay} />
        <DetailRow
          label="Deployment"
          value={
            isDisabled
              ? 'Disabled'
              : device.deploymentName
                ? device.deploymentType
                  ? `${device.deploymentName} (${device.deploymentType})`
                  : device.deploymentName
                : 'None'
          }
        />
        <div className="py-2">
          <div className="flex items-center justify-between gap-4">
            <span className="text-body-sm text-content-secondary">Storage Used</span>
            <span className="text-body-sm text-content-primary">
              {device.storageCapacityBytes
                ? `${device.storageUsed}% · ${formatStorageShort(device.storageUsedBytes)} / ${formatStorageShort(device.storageCapacityBytes)}`
                : `${device.storageUsed}%`}
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
            <div
              className="h-full rounded-full bg-brand-600"
              style={{ width: `${device.storageUsed}%` }}
            />
          </div>
        </div>
        <DetailRow label="Mac Address" value={device.macAddress?.trim() || '—'} />
      </div>

      {isRegistered && registeredDeviceId ? (
        <div className="mt-4 rounded-lg border border-surface-border bg-surface-muted/30 p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-body-sm font-medium text-content-primary">
              Facility Contact – Device Notifications
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 px-3"
              onClick={() => setFacilityOpen(true)}
            >
              Edit
            </Button>
          </div>
          <p className="text-caption text-content-secondary">
            Update contact, facility address, and timezone without re-registering the deployment.
          </p>
        </div>
      ) : null}

      {isRegistered && registeredDeviceId && !isDisabled ? (
        <div className="mt-4 rounded-lg border border-surface-border bg-surface-muted/30 p-4">
          <p className="mb-3 text-body-sm font-medium text-content-primary">Remote operations</p>
          <DeviceRemoteOps
            deviceId={registeredDeviceId}
            disabled={device.status !== 'online'}
          />
        </div>
      ) : null}

      {isRegistered && registeredDeviceId && !isDisabled ? (
        <div className="mt-4 rounded-lg border border-surface-border bg-surface-muted/30 p-4">
          <p className="mb-3 text-body-sm font-medium text-content-primary">Storage</p>
          <DeviceStoragePanel
            deviceId={registeredDeviceId}
            disabled={device.status !== 'online'}
            storageUsedBytes={device.storageUsedBytes}
            storageCapacityBytes={device.storageCapacityBytes}
            storageUsedPercent={device.storageUsed}
          />
        </div>
      ) : null}

      {canRestore && registeredDeviceId ? (
        <div className="mt-4 rounded-lg border border-status-warning/30 bg-status-warning/5 p-4">
          <p className="text-body-sm font-medium text-content-primary">
            {needsRepair ? 'Device needs repair' : 'Device disabled'}
          </p>
          <p className="mt-1 text-caption text-content-secondary">
            {needsRepair
              ? 'A previous Restore left this unit in a broken state. Click Repair to fix the fleet row, revoke auth, and queue a reboot for re-pair.'
              : 'Auth was revoked and the player should reboot. Click Restore when the unit is on-site — it will get a new pairing code, then you can claim, register, and attach to a deployment.'}
          </p>
          <Button
            type="button"
            size="sm"
            className="mt-3 h-9 gap-2"
            disabled={isRestoring}
            onClick={() => setRestoreOpen(true)}
          >
            <RotateCcw className="h-4 w-4" />
            {isRestoring
              ? 'Restoring…'
              : needsRepair
                ? 'Repair for re-pair'
                : 'Restore for re-pair'}
          </Button>
        </div>
      ) : null}

      <div className="mt-4 space-y-2">
        {canDisconnect && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 w-full gap-2"
            disabled={isDisconnecting}
            onClick={() => setDisconnectOpen(true)}
          >
            <Link2Off className="h-4 w-4" />
            {isDisconnecting ? 'Disconnecting…' : 'Disconnect'}
          </Button>
        )}
        {canAttach && (
          <Button
            type="button"
            size="sm"
            className="h-9 w-full gap-2"
            disabled={isAttaching}
            onClick={() => setAttachOpen(true)}
          >
            <Link2 className="h-4 w-4" />
            Attach to deployment
          </Button>
        )}
        {canDisable && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 w-full gap-2 hover:border-status-danger/30 hover:text-status-danger"
            disabled={isDisabling}
            onClick={() => setDisableOpen(true)}
          >
            <Ban className="h-4 w-4" />
            {isDisabling ? 'Disabling…' : 'Disable'}
          </Button>
        )}
        {isRegistered && isAttached && !isDisabled && (
          <p className="text-caption text-content-muted">
            To disable or re-pair, disconnect from the deployment first.
          </p>
        )}
        {canDisable && (
          <p className="text-caption text-content-muted">
            Disable frees the serial for a fresh pair → claim → register.
          </p>
        )}
        {canUseCardRecovery ? (
          <div
            className={cn(
              'space-y-2 rounded-lg border p-3',
              recoveryStatus.state === 'allowed' &&
                'border-brand-500/25 bg-brand-50/40 dark:bg-brand-600/10',
              recoveryStatus.state === 'used' &&
                'border-status-success/30 bg-status-success/5',
              (recoveryStatus.state === 'cancelled' || recoveryStatus.state === 'expired') &&
                'border-border-subtle bg-surface-muted/40',
              recoveryStatus.state === 'error' &&
                'border-status-danger/30 bg-status-danger/5',
              recoveryStatus.state === 'none' && 'border-border-subtle bg-transparent',
            )}
          >
            <p className="text-body-sm font-medium text-content-primary">
              {recoveryHeadline}
              {recoveryAllowed && recoveryExpiresLabel ? ` until ${recoveryExpiresLabel}` : ''}
            </p>
            <p className="text-caption text-content-secondary">{recoveryDetail}</p>
            {recoveryAllowed ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 w-full gap-2"
                disabled={isCancellingRecovery}
                onClick={() => void handleCancelCardRecovery()}
              >
                {isCancellingRecovery ? 'Cancelling…' : 'Cancel recovery'}
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 w-full gap-2"
                disabled={isAllowingRecovery || recoveryStatus.state === 'error'}
                onClick={() => setCardRecoveryOpen(true)}
              >
                <MemoryStick className="h-4 w-4" />
                {isAllowingRecovery ? 'Allowing…' : 'Allow card recovery'}
              </Button>
            )}
          </div>
        ) : null}
        <Button
          type="button"
          size="sm"
          className="h-9 w-full gap-2"
          disabled={isExportingSchedule}
          onClick={() => void handleExportSchedule()}
        >
          <Download className="h-4 w-4" />
          {isExportingSchedule ? 'Exporting…' : 'Export Schedule'}
        </Button>
      </div>

      <ConfirmModal
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        onConfirm={() => {
          void handleDisconnect();
        }}
        title="Disconnect device?"
        description={
          device.model.toUpperCase().includes('HD226')
            ? 'Unlinks only this unit from the cluster (other players stay). Clears this unit’s SD media and stops playback on the next heartbeat (logo until Attach). Slot stays reserved; token stays valid for Attach.'
            : 'Unlinks from the deployment, clears SD media, and stops playback on the next heartbeat (logo until Attach). Token stays valid for Attach.'
        }
        confirmLabel="Disconnect"
        tone="danger"
      />

      <ConfirmModal
        open={disableOpen}
        onClose={() => setDisableOpen(false)}
        onConfirm={() => {
          void handleDisable();
        }}
        title="Disable device?"
        description="Revokes the API token and frees the serial for re-pairing. Restart the simulator afterward to pair again."
        confirmLabel="Disable"
        tone="danger"
      />

      <ConfirmModal
        open={restoreOpen}
        onClose={() => setRestoreOpen(false)}
        onConfirm={() => {
          void handleRestore();
        }}
        title={needsRepair ? 'Repair device for re-pair?' : 'Restore disabled device?'}
        description={
          needsRepair
            ? 'Fixes the broken fleet row, keeps the device visible, revokes auth, and queues a reboot. After reboot the player shows a new pairing code — claim, register, then attach.'
            : 'Revokes auth and queues a reboot. The device stays visible as Disabled. After reboot the player shows a new pairing code — claim, register, then attach to your deployment.'
        }
        confirmLabel={needsRepair ? 'Repair' : 'Restore'}
      />

      <ConfirmModal
        open={cardRecoveryOpen}
        onClose={() => setCardRecoveryOpen(false)}
        onConfirm={() => {
          void handleAllowCardRecovery();
        }}
        title="Allow card recovery?"
        description={`For the next 15 minutes, one blank startup card with this serial can receive a new API token and resume the existing deployment. ${CARD_RECOVERY_REVOKE_WARNING} The current player keeps running until that claim succeeds. No re-pair and no new deployment.`}
        confirmLabel="Allow recovery"
      />

      <AttachDeviceModal
        open={attachOpen}
        deviceName={device.name}
        isSubmitting={isAttaching}
        onClose={() => setAttachOpen(false)}
        onSubmit={(deploymentId) => {
          void handleAttach(deploymentId);
        }}
      />

      <EditFacilityModal
        open={facilityOpen}
        device={device}
        isSaving={isSavingFacility}
        onClose={() => setFacilityOpen(false)}
        onSubmit={(payload) => {
          void handleFacilitySave(payload);
        }}
      />
    </Card>
  );
}
