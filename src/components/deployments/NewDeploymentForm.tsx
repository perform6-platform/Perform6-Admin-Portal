import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { DeploymentStepper } from './DeploymentStepper';
import {
  Badge,
  Button,
  CARD_SURFACE_CLASS,
  DatePicker,
  Dropdown,
  Input,
  SectionLabel,
} from '../ui';
import { useToast } from '../../context/ToastContext';
import { useCategories } from '../../hooks/useCategories';
import {
  useCategoryVariants,
  useDeploymentCategories,
  useDeploymentPreview,
  useDeploymentTypes,
  useRegisterDeployment,
} from '../../hooks/useDeployments';
import { useGlobalRotationSettings } from '../../hooks/useRotation';
import { useDevices as useInventoryDevices } from '../../hooks/useDevices';
import { formatScheduleTimeZoneLabel } from '../../lib/facilityLocation';
import { resolveStorageUrl } from '../../lib/libraryType';
import {
  formatPreviewDuration,
  parseDeploymentPreviewSlots,
  type PreviewAssignmentLabel,
} from '../../lib/deploymentPreview';
import {
  buildCategoryPalette,
  buildDeploymentScreens,
  categoryRequiresProgramPicker,
  deploymentRequiresField,
  deploymentRequiresVariant,
  findCategoryById,
  HD226_MAX_PLAYERS,
  isDefaultDeploymentType,
  isHdModel,
  isTouchscreenDeployment,
  isXcModel,
  isXtModel,
  orderCategoriesForDropdown,
  paletteLabel,
  playlistOptionsForCategory,
  touchscreenCategoryIds,
  XC_SCREEN_KEYS,
} from '../../lib/deploymentWizard';
import { namedPlaylistDisplayLabel } from '../../lib/contentCategoryGroups';
import {
  composeSiteAddress,
  titleCaseEnumLabel,
} from '../../lib/facilityLocation';
import { useFacilityTimezoneLookup } from '../../hooks/useFacilityTimezoneLookup';
import { cn } from '../../lib/cn';
import { createId } from '../../lib/createId';
import {
  formatDeploymentTypeLabel,
  formatPortalDate,
} from '../../lib/deploymentDisplay';
import { getApiErrorMessage } from '../../services/axios';
import type { DeviceInventoryItem } from '../../types/devices';
import type {
  RegisterClusterPayload,
  RegisterSinglePayload,
  RotationMode,
} from '../../types/deployments';

const TOTAL_STEPS = 4;

type DeviceHardwareKind = 'XC' | 'HD' | '';

type ScreenRoute = { categoryId: string; playlistKey?: string };

type HdPlayerRow = {
  id: string;
  pairingId: string;
  categoryId: string;
  playlistKey?: string;
};

function createHdRow(): HdPlayerRow {
  return {
    id: createId(),
    pairingId: '',
    categoryId: '',
    playlistKey: undefined,
  };
}

function deviceOptionLabel(device: DeviceInventoryItem): string {
  return `${device.deviceName || device.serialNumber || 'Device'} — ${device.model || 'Unknown'}${
    device.location ? ` · ${device.location}` : ''
  }`;
}

export interface NewDeploymentFormProps {
  onSuccess?: (message: string) => void;
}

export function NewDeploymentForm({ onSuccess }: NewDeploymentFormProps) {
  const { showToast } = useToast();
  const [step, setStep] = useState(1);

  const [deploymentType, setDeploymentType] = useState('');
  const [paletteIds, setPaletteIds] = useState<string[]>([]);
  const [fieldCategory, setFieldCategory] = useState('');
  const [exerciseVariant, setExerciseVariant] = useState('');
  const [rotationMode, setRotationMode] = useState<RotationMode>('GLOBAL');
  const [rotationStartDate, setRotationStartDate] = useState<Date | undefined>(new Date());

  const [deviceKind, setDeviceKind] = useState<DeviceHardwareKind>('');
  const [xcPairingId, setXcPairingId] = useState('');
  const [xcDeviceName, setXcDeviceName] = useState('');
  const [xcScreens, setXcScreens] = useState<Record<string, ScreenRoute>>({
    SCREEN_1: { categoryId: '' },
    SCREEN_2: { categoryId: '' },
    SCREEN_3: { categoryId: '' },
  });
  const [hdRows, setHdRows] = useState<HdPlayerRow[]>([createHdRow()]);

  const [deploymentName, setDeploymentName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [smsAlertsEnabled, setSmsAlertsEnabled] = useState(false);
  const [facilityAddress, setFacilityAddress] = useState('');
  const [facilityCity, setFacilityCity] = useState('');
  const [facilityState, setFacilityState] = useState('');
  const [facilityZip, setFacilityZip] = useState('');
  const [facilityTimezone, setFacilityTimezone] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  /** Apply Start Here / Phase 1 / Phase 2 defaults once per Custom session — not when user clears all. */
  const paletteDefaultsAppliedRef = useRef(false);

  const { data: types = [], isLoading: typesLoading } = useDeploymentTypes();
  const { data: fieldOptions = [], isLoading: fieldLoading } = useDeploymentCategories();
  const { data: variants = [], isLoading: variantsLoading } = useCategoryVariants(
    fieldCategory || null,
  );
  const { data: contentCategories = [], isLoading: contentCategoriesLoading } = useCategories();

  const { data: claimedInventory } = useInventoryDevices({ state: 'claimed', limit: 100 });
  const { mutateAsync: registerDeployment } = useRegisterDeployment();
  const { data: globalRotationSettings } = useGlobalRotationSettings();

  const isGlobalRotation = rotationMode === 'GLOBAL';
  const globalRotationStartDate = globalRotationSettings?.globalRotationStartDate ?? null;
  const effectivePreviewStartDate = isGlobalRotation
    ? globalRotationStartDate ?? undefined
    : rotationStartDate
      ? format(rotationStartDate, 'yyyy-MM-dd')
      : undefined;

  const claimedDevices = claimedInventory?.items ?? [];
  const isDefault = isDefaultDeploymentType(deploymentType);
  const isTouchscreen = isTouchscreenDeployment(deploymentType);

  const palette = useMemo(
    () => buildCategoryPalette(contentCategories),
    [contentCategories],
  );

  const touchCategoryIds = useMemo(
    () => touchscreenCategoryIds(contentCategories),
    [contentCategories],
  );

  const selectedPaletteCategories = useMemo(
    () => contentCategories.filter((category) => paletteIds.includes(category.id)),
    [contentCategories, paletteIds],
  );

  const paletteOptions = useMemo(
    () =>
      orderCategoriesForDropdown(selectedPaletteCategories).map((category) => ({
        value: category.id,
        label: paletteLabel(category),
      })),
    [selectedPaletteCategories],
  );

  // Custom → claimed HD226 only. Touchscreen → XT2145 only.
  const xcDevices = useMemo(
    () =>
      claimedDevices.filter(
        (device) => isXcModel(device.model) && !isXtModel(device.model),
      ),
    [claimedDevices],
  );

  const hdDevices = useMemo(
    () =>
      claimedDevices.filter(
        (device) => isHdModel(device.model) && !isXtModel(device.model),
      ),
    [claimedDevices],
  );

  const xtDevices = useMemo(
    () => claimedDevices.filter((device) => isXtModel(device.model)),
    [claimedDevices],
  );

  const selectedXcDevice = useMemo(
    () => xcDevices.find((device) => device.pairingId === xcPairingId),
    [xcDevices, xcPairingId],
  );

  const selectedXtDevice = useMemo(
    () => xtDevices.find((device) => device.pairingId === xcPairingId),
    [xtDevices, xcPairingId],
  );

  const selectedClaimedDevice = useMemo(
    () =>
      isTouchscreen
        ? selectedXtDevice
        : selectedXcDevice ??
          hdDevices.find((device) => device.pairingId === xcPairingId),
    [isTouchscreen, selectedXtDevice, selectedXcDevice, hdDevices, xcPairingId],
  );

  const screenCategoryPayload = useMemo(() => {
    if (!isDefault) return undefined;

    if (deviceKind === 'XC') {
      return XC_SCREEN_KEYS.map((screenKey) => {
        const route = xcScreens[screenKey] ?? { categoryId: '' };
        return {
          screenKey,
          categoryId: route.categoryId,
          ...(route.playlistKey ? { playlistKey: route.playlistKey } : {}),
        };
      }).filter((entry) => Boolean(entry.categoryId));
    }

    if (deviceKind === 'HD') {
      return hdRows
        .map((row, index) => {
          const screen = buildDeploymentScreens(hdRows.length)[index];
          if (!screen || !row.categoryId) return null;
          return {
            screenKey: screen.screenKey,
            categoryId: row.categoryId,
            ...(row.playlistKey ? { playlistKey: row.playlistKey } : {}),
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    }

    return undefined;
  }, [isDefault, deviceKind, xcScreens, hdRows]);

  // Prefer categories actually assigned to screens; fall back to palette on step 1.
  // Touchscreen always uses fixed system categories (default / start-here / phase-1…).
  const assignedCategoryIds = useMemo(() => {
    if (isTouchscreen) return touchCategoryIds;
    if (!screenCategoryPayload?.length) return paletteIds;
    return [...new Set(screenCategoryPayload.map((entry) => entry.categoryId))];
  }, [isTouchscreen, touchCategoryIds, screenCategoryPayload, paletteIds]);

  const needsField = useMemo(
    () =>
      (isDefault || isTouchscreen) &&
      deploymentRequiresField(contentCategories, assignedCategoryIds),
    [isDefault, isTouchscreen, contentCategories, assignedCategoryIds],
  );

  const needsVariant = useMemo(
    () =>
      (isDefault || isTouchscreen) &&
      deploymentRequiresVariant(contentCategories, assignedCategoryIds),
    [isDefault, isTouchscreen, contentCategories, assignedCategoryIds],
  );

  const previewQuery = useMemo(() => {
    if (step < 3 || !deploymentType) return null;
    if (needsField && !fieldCategory) return null;
    if (needsVariant && !exerciseVariant) return null;
    if (isDefault && (!screenCategoryPayload || screenCategoryPayload.length === 0)) {
      return null;
    }

    return {
      deploymentType,
      ...(fieldCategory ? { fieldCategory } : {}),
      ...(exerciseVariant ? { exerciseVariant } : {}),
      rotationMode,
      rotationStartDate: effectivePreviewStartDate,
      screenCategories: screenCategoryPayload,
    };
  }, [
    step,
    deploymentType,
    fieldCategory,
    exerciseVariant,
    rotationMode,
    effectivePreviewStartDate,
    screenCategoryPayload,
    isDefault,
    needsField,
    needsVariant,
  ]);

  const { data: preview, isLoading: previewLoading } = useDeploymentPreview(previewQuery);

  // Same labels as Step 2: Zone 1 (Mobility / Stability), Full Program (4-Zone), etc.
  const previewAssignmentLabels = useMemo((): PreviewAssignmentLabel[] => {
    if (!screenCategoryPayload?.length) return [];
    return screenCategoryPayload.map((entry) => {
      const category = findCategoryById(contentCategories, entry.categoryId);
      if (entry.playlistKey) {
        const playlist = category?.playlists.find(
          (item) => item.playlistKey === entry.playlistKey,
        );
        return {
          screenKey: entry.screenKey,
          label: namedPlaylistDisplayLabel(
            playlist ?? {
              name: entry.playlistKey,
              playlistKey: entry.playlistKey,
            },
          ),
        };
      }
      return {
        screenKey: entry.screenKey,
        label: category ? paletteLabel(category) : entry.screenKey,
      };
    });
  }, [screenCategoryPayload, contentCategories]);

  const previewSlots = useMemo(
    () => parseDeploymentPreviewSlots(preview, previewAssignmentLabels),
    [preview, previewAssignmentLabels],
  );

  useEffect(() => {
    if (types.length > 0 && !deploymentType) {
      setDeploymentType(types[0]!.value);
    }
  }, [types, deploymentType]);

  // Clear device picks when switching Custom ↔ Touchscreen so lists stay type-safe.
  useEffect(() => {
    setXcPairingId('');
    setXcDeviceName('');
    setHdRows([createHdRow()]);
    if (isDefault) {
      setDeviceKind('HD');
    } else {
      setDeviceKind('');
    }
  }, [deploymentType, isDefault]);

  useEffect(() => {
    if (!isDefault) {
      paletteDefaultsAppliedRef.current = false;
      return;
    }
    if (paletteDefaultsAppliedRef.current || !contentCategories.length) return;
    const defaults = ['start-here', 'phase-1', 'phase-2']
      .map((slug) => contentCategories.find((category) => category.slug === slug)?.id)
      .filter((id): id is string => Boolean(id));
    paletteDefaultsAppliedRef.current = true;
    if (defaults.length > 0) setPaletteIds(defaults);
  }, [isDefault, contentCategories]);

  useEffect(() => {
    if (!needsField) {
      setFieldCategory('');
      return;
    }
    if (fieldOptions.length > 0 && !fieldCategory) {
      setFieldCategory(fieldOptions[0]!.value);
    }
  }, [needsField, fieldOptions, fieldCategory]);

  useEffect(() => {
    if (!needsVariant) {
      setExerciseVariant('');
      return;
    }
    if (variants.length > 0) {
      const stillValid = variants.some((variant) => variant.value === exerciseVariant);
      if (!stillValid) setExerciseVariant(variants[0]!.value);
    } else {
      setExerciseVariant('');
    }
  }, [needsVariant, variants, exerciseVariant]);

  useEffect(() => {
    if (selectedXcDevice?.deviceName && !xcDeviceName) {
      setXcDeviceName(selectedXcDevice.deviceName);
    }
  }, [selectedXcDevice, xcDeviceName]);

  // Switching XC ↔ HD within Custom clears the other path's device selection.
  useEffect(() => {
    if (!isDefault) return;
    setXcPairingId('');
    setXcDeviceName('');
    if (deviceKind === 'HD') {
      setHdRows((rows) => (rows.length > 0 ? rows : [createHdRow()]));
    }
  }, [deviceKind, isDefault]);

  useEffect(() => {
    setXcScreens((current) => {
      const next = { ...current };
      for (const screenKey of XC_SCREEN_KEYS) {
        const route = next[screenKey];
        if (route?.categoryId && !paletteIds.includes(route.categoryId)) {
          next[screenKey] = { categoryId: '' };
        }
      }
      return next;
    });
    setHdRows((rows) =>
      rows.map((row) =>
        row.categoryId && !paletteIds.includes(row.categoryId)
          ? { ...row, categoryId: '', playlistKey: undefined }
          : row,
      ),
    );
  }, [paletteIds]);

  function togglePalette(categoryId: string) {
    setPaletteIds((current) =>
      current.includes(categoryId)
        ? current.filter((id) => id !== categoryId)
        : [...current, categoryId],
    );
  }

  function updateHdRow(id: string, patch: Partial<HdPlayerRow>) {
    setHdRows((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function addHdRow() {
    if (hdRows.length >= HD226_MAX_PLAYERS) {
      showToast({
        title: `Maximum ${HD226_MAX_PLAYERS} HD226 players per deployment`,
        variant: 'error',
      });
      return;
    }
    setHdRows((rows) => [...rows, createHdRow()]);
  }

  function removeHdRow(id: string) {
    setHdRows((rows) => (rows.length <= 1 ? rows : rows.filter((row) => row.id !== id)));
  }

  function routeValid(categoryId: string, playlistKey?: string): boolean {
    if (!categoryId || !paletteIds.includes(categoryId)) return false;
    const category = findCategoryById(contentCategories, categoryId);
    if (category && categoryRequiresProgramPicker(category.scope)) {
      return Boolean(playlistKey);
    }
    return true;
  }

  function step1Valid(): boolean {
    if (!deploymentType) return false;
    if (isDefault) {
      if (paletteIds.length === 0) return false;
      if (needsField && !fieldCategory) return false;
      if (needsVariant && !exerciseVariant) return false;
      return true;
    }
    if (isTouchscreen) {
      // Fixed categories — Field/Variant required so BY_FIELD playlists resolve.
      if (needsField && !fieldCategory) return false;
      if (needsVariant && !exerciseVariant) return false;
      return true;
    }
    return true;
  }

  function step2Valid(): boolean {
    if (!isDefault) {
      // Touchscreen: must be a claimed XT2145 (not XC/HD).
      return Boolean(xcPairingId && xtDevices.some((device) => device.pairingId === xcPairingId));
    }

    if (deviceKind === 'XC') {
      if (!xcPairingId || !xcDevices.some((device) => device.pairingId === xcPairingId)) {
        return false;
      }
      return XC_SCREEN_KEYS.every((screenKey) => {
        const route = xcScreens[screenKey];
        return routeValid(route?.categoryId ?? '', route?.playlistKey);
      });
    }

    if (deviceKind === 'HD') {
      if (hdRows.length < 1) return false;
      const pairingIds = hdRows.map((row) => row.pairingId);
      if (pairingIds.some((id) => !id)) return false;
      if (new Set(pairingIds).size !== pairingIds.length) return false;
      const hdPairingSet = new Set(hdDevices.map((device) => device.pairingId));
      if (pairingIds.some((id) => !hdPairingSet.has(id))) return false;
      return hdRows.every((row) => routeValid(row.categoryId, row.playlistKey));
    }

    return false;
  }

  function canGoNext(): boolean {
    if (step === 1) return step1Valid();
    if (step === 2) return step2Valid();
    if (step === 3) return true;
    return Boolean(deploymentName.trim()) && siteContactValid();
  }

  function siteContactValid(): boolean {
    const email = ownerEmail.trim();
    if (!ownerName.trim() || !email) return false;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
    if (
      !facilityAddress.trim() ||
      !facilityCity.trim() ||
      !facilityState.trim() ||
      !facilityZip.trim() ||
      !facilityTimezone.trim()
    ) {
      return false;
    }
    if (smsAlertsEnabled && !ownerPhone.trim()) return false;
    return true;
  }

  function buildSiteContact() {
    const composed = composeSiteAddress({
      facilityAddress,
      facilityCity,
      facilityState,
      facilityZip,
    });
    return {
      ownerName: ownerName.trim(),
      ownerEmail: ownerEmail.trim(),
      ...(ownerPhone.trim() ? { ownerPhone: ownerPhone.trim() } : {}),
      smsAlertsEnabled,
      facilityAddress: facilityAddress.trim(),
      facilityCity: facilityCity.trim(),
      facilityState: facilityState.trim().toUpperCase(),
      facilityZip: facilityZip.trim(),
      timezone: facilityTimezone.trim(),
      ...(composed ? { siteAddress: composed } : {}),
    };
  }

  const {
    addressComplete: facilityAddressComplete,
    timezoneOptions,
    suggestedZones,
    isLookingUp: timezoneLookingUp,
    lookupError: timezoneLookupError,
  } = useFacilityTimezoneLookup({
    facilityAddress,
    facilityCity,
    facilityState,
    facilityZip,
    currentTimezone: facilityTimezone,
  });

  useEffect(() => {
    if (!facilityAddressComplete) {
      setFacilityTimezone('');
      return;
    }
    if (suggestedZones.length === 0) return;
    setFacilityTimezone((current) => {
      if (current && suggestedZones.includes(current)) return current;
      return suggestedZones[0]!;
    });
  }, [facilityAddressComplete, suggestedZones]);

  function resetForm() {
    setStep(1);
    paletteDefaultsAppliedRef.current = false;
    setPaletteIds([]);
    setFieldCategory('');
    setExerciseVariant('');
    setRotationMode('GLOBAL');
    setRotationStartDate(new Date());
    setDeviceKind('HD');
    setXcPairingId('');
    setXcDeviceName('');
    setXcScreens({
      SCREEN_1: { categoryId: '' },
      SCREEN_2: { categoryId: '' },
      SCREEN_3: { categoryId: '' },
    });
    setHdRows([createHdRow()]);
    setDeploymentName('');
    setOwnerName('');
    setOwnerEmail('');
    setOwnerPhone('');
    setFacilityAddress('');
    setFacilityCity('');
    setFacilityState('');
    setFacilityZip('');
    setFacilityTimezone('');
  }

  async function handleDeploy() {
    if (!step1Valid() || !step2Valid()) {
      showToast({ title: 'Complete configuration and device steps first', variant: 'error' });
      return;
    }
    if (!deploymentName.trim()) {
      showToast({
        title: 'Deployment name is required',
        variant: 'error',
      });
      return;
    }
    if (!siteContactValid()) {
      showToast({
        title: smsAlertsEnabled && !ownerPhone.trim()
          ? 'Contact phone is required when SMS alerts are enabled'
          : 'Contact name, email, facility address, and timezone are required',
        variant: 'error',
      });
      return;
    }

    const dateStr =
      rotationMode === 'DEVICE' && rotationStartDate
        ? format(rotationStartDate, 'yyyy-MM-dd')
        : undefined;
    const siteContact = buildSiteContact();
    const trimmedDeploymentName = deploymentName.trim();

    setIsSubmitting(true);
    try {
      if (isDefault && deviceKind === 'HD') {
        const screens = buildDeploymentScreens(hdRows.length);
        const members = hdRows.map((row, index) => {
          const device = hdDevices.find((entry) => entry.pairingId === row.pairingId);
          return {
            memberKey: screens[index]!.memberKey,
            pairingId: row.pairingId,
            deviceName: device?.deviceName ?? screens[index]!.label,
          };
        });

        const payload: RegisterClusterPayload = {
          hardwareProfile: 'HD226',
          members,
          name: trimmedDeploymentName,
          deploymentType,
          ...(fieldCategory ? { fieldCategory } : {}),
          ...(exerciseVariant ? { exerciseVariant } : {}),
          rotationMode,
          ...(dateStr ? { rotationStartDate: dateStr } : {}),
          brandingMode: 'NONE',
          screenCategories: screenCategoryPayload,
          siteContact,
        };

        const result = await registerDeployment(payload);
        showToast({
          title: result.message || 'Deployment registered',
          variant: 'success',
        });
        onSuccess?.(result.message || 'Deployment registered');
        resetForm();
        return;
      }

      if (!xcPairingId && !(isDefault && deviceKind === 'HD')) {
        showToast({ title: 'Select a claimed device', variant: 'error' });
        setIsSubmitting(false);
        return;
      }

      const payload: RegisterSinglePayload = {
        pairingId: xcPairingId,
        name: trimmedDeploymentName,
        deploymentType,
        ...(fieldCategory ? { fieldCategory } : {}),
        ...(exerciseVariant ? { exerciseVariant } : {}),
        rotationMode,
        ...(dateStr ? { rotationStartDate: dateStr } : {}),
        deviceName: xcDeviceName.trim()
          ? xcDeviceName.trim()
          : (selectedClaimedDevice?.deviceName ?? undefined),
        hardwareProfile: selectedClaimedDevice?.model ?? 'XT2145',
        brandingMode: 'NONE',
        screenCategories: isDefault ? screenCategoryPayload : undefined,
        siteContact,
      };

      const result = await registerDeployment(payload);
      showToast({
        title: result.message || 'Deployment registered',
        message: result.data.apiToken
          ? 'API token was issued — store it securely; it is shown once.'
          : undefined,
        variant: 'success',
      });
      onSuccess?.(result.message || 'Deployment registered');
      resetForm();
    } catch (error) {
      showToast({
        title: getApiErrorMessage(error, 'Failed to register deployment'),
        variant: 'error',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function renderCategoryProgramPickers(args: {
    categoryId: string;
    playlistKey?: string;
    onCategoryChange: (categoryId: string) => void;
    onPlaylistChange: (playlistKey?: string) => void;
  }) {
    const category = findCategoryById(contentCategories, args.categoryId);
    const showProgram =
      category && categoryRequiresProgramPicker(category.scope);
    const programOptions = playlistOptionsForCategory(category);

    return (
      <div className="space-y-2">
        <Dropdown
          options={[
            { value: '', label: 'Select category…' },
            ...paletteOptions,
          ]}
          value={args.categoryId}
          onChange={(value) => args.onCategoryChange(value)}
          fullWidth
          disabled={contentCategoriesLoading || paletteOptions.length === 0}
        />
        {showProgram && (
          <Dropdown
            options={[
              { value: '', label: 'Select zone…' },
              ...programOptions,
            ]}
            value={args.playlistKey ?? ''}
            onChange={(value) => args.onPlaylistChange(value || undefined)}
            fullWidth
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <DeploymentStepper currentStep={step} totalSteps={TOTAL_STEPS} />

      {step === 1 && (
        <div className={cn(CARD_SURFACE_CLASS, 'space-y-4 p-4 sm:p-6')}>
          <SectionLabel className="block">Step 1 — Configuration</SectionLabel>

          <div>
            <p className="mb-1 text-xs font-medium text-content-muted">Deployment type</p>
            <Dropdown
              options={types.map((type) => ({ value: type.value, label: type.label }))}
              value={deploymentType}
              onChange={setDeploymentType}
              fullWidth
              disabled={typesLoading}
            />
          </div>

          {isDefault ? (
            <>
              <p className="rounded-lg border border-surface-border bg-surface-muted/20 p-4 text-body-sm text-content-secondary">
                Custom deployments allow you to select Content Categories, configure playlist
                assignments, and customize Rotation Schedule settings to meet the requirements of
                each installation.
              </p>
              <div className="space-y-2 rounded-lg border border-surface-border p-4">
                <div>
                  <p className="text-body-sm font-medium text-content-primary">
                    Content categories for this deployment
                  </p>
                  <p className="text-caption text-content-secondary">
                    Start Here, Phase 1, and Phase 2 are selected by default. You may clear all and
                    pick any categories — at least one is required before Next. Content Type /
                    Environment appear when a selected category needs them (e.g. Phase 1).
                  </p>
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {palette.map((category) => {
                    const checked = paletteIds.includes(category.id);
                    return (
                      <label
                        key={category.id}
                        className={cn(
                          'flex cursor-pointer items-center gap-2 rounded-md border px-4 py-2 text-body-sm',
                          checked
                            ? 'border-brand-500/40 bg-brand-500/10 text-brand-700 dark:text-brand-300'
                            : 'border-surface-border bg-surface-muted/20 text-content-secondary',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-brand-600"
                          checked={checked}
                          onChange={() => togglePalette(category.id)}
                        />
                        <span className="font-medium">{paletteLabel(category)}</span>
                      </label>
                    );
                  })}
                </div>
                {paletteIds.length === 0 && (
                  <p className="text-caption text-status-warning">
                    Select at least one content category to continue.
                  </p>
                )}
                {contentCategoriesLoading && (
                  <p className="text-caption text-content-muted">Loading categories…</p>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-surface-border bg-surface-muted/20 p-4 text-body-sm text-content-secondary">
              Touchscreen deployments use the fixed Content Categories (Default, Start Here, Phase
              1, Phase 2, Full Program). Select Content Type (Fitness/Golf) and Environment
              (Wall/No Wall) below to determine the appropriate programming.
            </div>
          )}

          {needsField && (
            <div>
              <p className="mb-1 text-xs font-medium text-content-muted">Content Type</p>
              <Dropdown
                options={fieldOptions.map((option) => ({
                  value: option.value,
                  label: option.label,
                }))}
                value={fieldCategory}
                onChange={(value) => {
                  setFieldCategory(value);
                  setExerciseVariant('');
                }}
                fullWidth
                disabled={fieldLoading}
              />
            </div>
          )}

          {needsVariant && (
            <div>
              <p className="mb-1 text-xs font-medium text-content-muted">Environment</p>
              <Dropdown
                options={variants.map((variant) => ({
                  value: variant.value,
                  label: variant.label,
                }))}
                value={exerciseVariant}
                onChange={setExerciseVariant}
                fullWidth
                disabled={variantsLoading || !fieldCategory}
              />
            </div>
          )}

          <div className="space-y-3">
            <p className="text-xs font-medium text-content-muted">Rotation schedule</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <label
                className={cn(
                  'flex cursor-pointer flex-col gap-1 rounded-lg border px-4 py-2 text-body-sm',
                  rotationMode === 'GLOBAL'
                    ? 'border-brand-500/40 bg-brand-500/10 text-brand-700 dark:text-brand-300'
                    : 'border-surface-border bg-surface-muted/20 text-content-secondary',
                )}
              >
                <span className="flex items-center gap-2 font-medium">
                  <input
                    type="radio"
                    name="rotationMode"
                    className="accent-brand-600"
                    checked={rotationMode === 'GLOBAL'}
                    onChange={() => setRotationMode('GLOBAL')}
                  />
                  Global Rotation
                </span>
                <span className="pl-6 text-caption text-content-secondary">
                  Deployment follows the synchronized Perform6 global rotation.
                </span>
              </label>
              <label
                className={cn(
                  'flex cursor-pointer flex-col gap-1 rounded-lg border px-4 py-2 text-body-sm',
                  rotationMode === 'DEVICE'
                    ? 'border-brand-500/40 bg-brand-500/10 text-brand-700 dark:text-brand-300'
                    : 'border-surface-border bg-surface-muted/20 text-content-secondary',
                )}
              >
                <span className="flex items-center gap-2 font-medium">
                  <input
                    type="radio"
                    name="rotationMode"
                    className="accent-brand-600"
                    checked={rotationMode === 'DEVICE'}
                    onChange={() => setRotationMode('DEVICE')}
                  />
                  Custom Rotation
                </span>
                <span className="pl-6 text-caption text-content-secondary">
                  Deployment follows an independent rotation based on its configured start date.
                </span>
              </label>
            </div>
          </div>

          {rotationMode === 'DEVICE' ? (
            <div>
              <p className="mb-1 text-xs font-medium text-content-muted">Rotation start date</p>
              <DatePicker value={rotationStartDate} onChange={setRotationStartDate} />
              <p className="mt-1 text-caption text-content-secondary">
                This date establishes Day 1 for this deployment.
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-surface-border bg-surface-muted/20 p-4 text-body-sm text-content-secondary">
              {globalRotationStartDate ? (
                <>
                  <p>
                    Global Day 1 :{' '}
                    <span className="font-medium text-content-primary">
                      {formatPortalDate(globalRotationStartDate)}
                    </span>
                  </p>
                  {globalRotationSettings?.currentRotationDay != null && (
                    <p className="mt-1">
                      Current platform day : Day {globalRotationSettings.currentRotationDay} of 36
                    </p>
                  )}
                </>
              ) : (
                <p className="text-status-warning">
                  Global rotation is not configured yet. Set the start date on the Rotation page
                  before content sync begins.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className={cn(CARD_SURFACE_CLASS, 'space-y-4 p-4 sm:p-6')}>
          <SectionLabel className="block">Step 2 — Device</SectionLabel>
          <p className="text-body-sm text-content-secondary">
            {isDefault
              ? 'Assign claimed BrightSign players and map each output to a category from Step 1.'
              : 'Select a claimed BrightSign player for this deployment.'}
          </p>

          {isDefault ? (
            <>
              <p className="text-caption text-content-muted">
                Custom deployments list claimed HD226 players only.
              </p>

              <div className="space-y-4">
                  {hdRows.map((row, index) => {
                    const usedPairingIds = new Set(
                      hdRows
                        .filter((entry) => entry.id !== row.id && entry.pairingId)
                        .map((entry) => entry.pairingId),
                    );
                    const available = hdDevices.filter(
                      (device) =>
                        !usedPairingIds.has(device.pairingId ?? '') ||
                        device.pairingId === row.pairingId,
                    );
                    const screen = buildDeploymentScreens(hdRows.length)[index];

                    return (
                      <div
                        key={row.id}
                        className="space-y-2 rounded-lg border border-surface-border p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-body-sm font-medium text-content-primary">
                            {screen?.label ?? `Device ${index + 1} · Screen ${index + 1}`}
                          </p>
                          {hdRows.length > 1 && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-8 px-2"
                              onClick={() => removeHdRow(row.id)}
                            >
                              Remove
                            </Button>
                          )}
                        </div>

                        <div>
                          <p className="mb-1 text-xs font-medium text-content-muted">
                            HD226 device
                          </p>
                          <Dropdown
                            options={[
                              { value: '', label: 'Select claimed HD226…' },
                              ...available.map((device) => ({
                                value: device.pairingId ?? '',
                                label: deviceOptionLabel(device),
                              })),
                            ]}
                            value={row.pairingId}
                            onChange={(value) => updateHdRow(row.id, { pairingId: value })}
                            fullWidth
                          />
                        </div>

                        <div>
                          <p className="mb-1 text-xs font-medium text-content-muted">
                            Player screen category
                          </p>
                          {renderCategoryProgramPickers({
                            categoryId: row.categoryId,
                            playlistKey: row.playlistKey,
                            onCategoryChange: (categoryId) =>
                              updateHdRow(row.id, {
                                categoryId,
                                playlistKey: undefined,
                              }),
                            onPlaylistChange: (playlistKey) =>
                              updateHdRow(row.id, { playlistKey }),
                          })}
                        </div>
                      </div>
                    );
                  })}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 px-4"
                    onClick={addHdRow}
                    disabled={hdRows.length >= HD226_MAX_PLAYERS}
                  >
                    Add Device
                  </Button>
                  {hdDevices.length < hdRows.length && (
                    <p className="text-caption text-status-warning">
                      Need {hdRows.length} claimed HD226 devices. Currently: {hdDevices.length}.
                    </p>
                  )}
                </div>
            </>
          ) : (
            <div className="space-y-4 rounded-lg border border-surface-border p-4">
              <p className="text-body-sm text-content-secondary">
                Touchscreen Deployments require one BrightSign XT2145 player. Only claimed XT2145
                devices are listed.
              </p>
              <Dropdown
                options={[
                  { value: '', label: 'Select claimed XT2145…' },
                  ...xtDevices.map((device) => ({
                    value: device.pairingId ?? '',
                    label: deviceOptionLabel(device),
                  })),
                ]}
                value={xcPairingId}
                onChange={setXcPairingId}
                fullWidth
              />
              {xtDevices.length === 0 && (
                <p className="text-caption text-status-warning">
                  No claimed XT2145 devices available.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {step === 3 && (
        <div className={cn(CARD_SURFACE_CLASS, 'w-full space-y-4 p-4 sm:p-6')}>
          <SectionLabel className="block">Step 3 — Preview</SectionLabel>
          <p className="text-body-sm text-content-secondary">
            Videos and rotation for the categories assigned to your selected device screens.
          </p>
          <p className="text-caption text-content-muted">
            Schedule:{' '}
            {rotationMode === 'GLOBAL'
              ? `Global Rotation${
                  globalRotationStartDate
                    ? ` · ${formatPortalDate(globalRotationStartDate)}`
                    : ''
                }`
              : rotationStartDate
                ? `Custom Rotation · ${formatPortalDate(rotationStartDate)}`
                : '—'}
          </p>
          {previewLoading && (
            <p className="text-body-sm text-content-muted">Loading preview…</p>
          )}
          {!previewLoading && previewSlots.length === 0 && (
            <p className="text-body-sm text-content-muted">
              No preview content for this configuration.
            </p>
          )}
          <div className="max-h-[min(70vh,560px)] w-full space-y-4 overflow-y-auto pr-1">
            {previewSlots.map((slot) => (
              <section key={slot.key} className="w-full">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-caption font-semibold tracking-wide text-content-muted">
                    {slot.label}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    {slot.isRotating ? (
                      <Badge variant="brand">
                        {rotationMode === 'GLOBAL' ? 'Global Rotation' : 'Custom Rotation'} · Day
                        1–36
                      </Badge>
                    ) : (
                      <Badge variant="neutral">All Days</Badge>
                    )}
                    <Badge variant="success">
                      {slot.items.length} video{slot.items.length === 1 ? '' : 's'}
                    </Badge>
                  </div>
                </div>
                <ul
                  className={cn(
                    'grid w-full gap-2',
                    slot.isRotating
                      ? 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
                      : 'grid-cols-1',
                  )}
                >
                  {slot.items.map((item, index) => {
                    const thumbnailUrl = resolveStorageUrl(item.thumbnail);
                    const durationLabel = formatPreviewDuration(item.duration);
                    return (
                      <li
                        key={`${slot.key}-${item.mediaVersionId || item.day}-${index}`}
                        className="flex w-full items-start gap-4 rounded-lg border border-surface-border bg-surface-muted/30 px-4 py-2"
                      >
                        <div className="relative h-12 w-20 shrink-0 overflow-hidden rounded-md border border-surface-border bg-surface-muted">
                          {thumbnailUrl ? (
                            <img
                              src={thumbnailUrl}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-caption text-content-muted">
                              —
                            </div>
                          )}
                          {slot.isRotating && (
                            <span className="absolute bottom-0 left-0 right-0 bg-brand-600/90 px-2 py-0.5 text-center text-[10px] font-semibold text-white">
                              Day {item.day}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-body-sm font-medium text-content-primary">
                            {item.video}
                          </p>
                          <p className="text-caption text-content-secondary">
                            {slot.isRotating ? `Day ${item.day}` : 'All Days'}
                            {durationLabel ? ` · ${durationLabel}` : ''}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className={cn(CARD_SURFACE_CLASS, 'space-y-4 p-4 sm:p-6')}>
          <SectionLabel className="block">Step 4 — Finalize deployment</SectionLabel>

          <Input
            label="Deployment Name"
            placeholder="P6-HD-D2"
            value={deploymentName}
            onChange={(event) => setDeploymentName(event.target.value)}
            required
          />
          <p className="text-caption text-content-muted">
            This name identifies the deployment in Registered Deployments. It stays
            independent of device names and serial numbers.
          </p>

          <div className="space-y-4">
            <p className="text-xs font-medium text-content-muted">
              Facility Contact – Device Notifications
            </p>
            <p className="text-body-sm text-content-secondary">
              This contact will receive notifications about device connectivity and content
              synchronization.
            </p>
            <Input
              label="Contact Name"
              placeholder="John Smith"
              value={ownerName}
              onChange={(event) => setOwnerName(event.target.value)}
              required
            />
            <Input
              label="Contact Email"
              type="email"
              placeholder="john@example.com"
              value={ownerEmail}
              onChange={(event) => setOwnerEmail(event.target.value)}
              required
            />
            <Input
              label="Facility Address"
              placeholder="123 Main Street"
              value={facilityAddress}
              onChange={(event) => setFacilityAddress(event.target.value)}
              required
            />
            <Input
              label="City"
              placeholder="Jacksonville"
              value={facilityCity}
              onChange={(event) => setFacilityCity(event.target.value)}
              required
            />
            <Input
              label="State"
              placeholder="FL"
              value={facilityState}
              onChange={(event) => setFacilityState(event.target.value.toUpperCase())}
              required
            />
            <Input
              label="ZIP Code"
              placeholder="32256"
              value={facilityZip}
              onChange={(event) => setFacilityZip(event.target.value)}
              required
            />
            <Input
              label="Contact Phone"
              placeholder="(555) 555-0100"
              value={ownerPhone}
              onChange={(event) => setOwnerPhone(event.target.value)}
            />
            <label
              className={cn(
                'flex cursor-pointer items-start gap-2 rounded-md border px-4 py-3 text-body-sm',
                smsAlertsEnabled
                  ? 'border-brand-500/40 bg-brand-500/10 text-brand-700 dark:text-brand-300'
                  : 'border-surface-border bg-surface-muted/20 text-content-secondary',
              )}
            >
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-brand-600"
                checked={smsAlertsEnabled}
                onChange={(event) => setSmsAlertsEnabled(event.target.checked)}
              />
              <span>
                <span className="block font-medium text-content-primary">
                  SMS Alert & Notifications
                </span>
                <span className="mt-0.5 block text-caption text-content-muted">
                  When enabled, offline prefetch alerts are texted to the contact phone above.
                </span>
              </span>
            </label>
            <div>
              <p className="mb-1 text-xs font-medium text-content-muted">Facility Time Zone</p>
              <Dropdown
                options={timezoneOptions}
                value={facilityTimezone}
                onChange={setFacilityTimezone}
                fullWidth
                disabled={!facilityAddressComplete || timezoneLookingUp}
                placeholder={
                  !facilityAddressComplete
                    ? 'Fill address, city, state, and ZIP first'
                    : timezoneLookingUp
                      ? 'Looking up timezone…'
                      : 'Select timezone'
                }
              />
              <p className="mt-1 text-caption text-content-muted">
                {timezoneLookupError
                  ? timezoneLookupError
                  : 'Fetched from the facility address once street, city, state, and ZIP are filled. Confirm the IANA zone (DST is automatic).'}
              </p>
            </div>
          </div>

          <div className="space-y-2 rounded-lg border border-surface-border bg-surface-muted/20 p-4 text-body-sm text-content-secondary">
            <p>
              <span className="font-medium text-content-primary">Deployment Name:</span>{' '}
              {deploymentName.trim() || '—'}
            </p>
            <p>
              <span className="font-medium text-content-primary">Deployment Type:</span>{' '}
              {formatDeploymentTypeLabel(deploymentType)}
            </p>
            <p>
              <span className="font-medium text-content-primary">Categories:</span>{' '}
              {isDefault
                ? selectedPaletteCategories
                    .map((category) => paletteLabel(category))
                    .join(', ') || '—'
                : 'Fixed touchscreen categories'}
            </p>
            {((isDefault || isTouchscreen) && (needsField || needsVariant)) && (
              <p>
                <span className="font-medium text-content-primary">Content Type / Environment:</span>{' '}
                {titleCaseEnumLabel(fieldCategory)} / {titleCaseEnumLabel(exerciseVariant)}
              </p>
            )}
            <p>
              <span className="font-medium text-content-primary">Rotation Schedule:</span>{' '}
              {rotationMode === 'GLOBAL'
                ? `Global Rotation${
                    globalRotationStartDate
                      ? ` · ${formatPortalDate(globalRotationStartDate)}`
                      : ''
                  }`
                : rotationStartDate
                  ? `Custom Rotation · ${formatPortalDate(rotationStartDate)}`
                  : '—'}
            </p>
            <p>
              <span className="font-medium text-content-primary">Hardware:</span>{' '}
              {isDefault
                ? `HD226 · ${hdRows.length} player${hdRows.length === 1 ? '' : 's'}`
                : 'XT2145'}
            </p>
            <p>
              <span className="font-medium text-content-primary">Facility:</span>{' '}
              {[facilityCity.trim(), facilityState.trim().toUpperCase()]
                .filter(Boolean)
                .join(', ')}
              {facilityZip.trim() ? ` ${facilityZip.trim()}` : ''}
              {facilityTimezone ? ` · ${formatScheduleTimeZoneLabel(facilityTimezone)}` : ''}
            </p>

            {isDefault && (
              <div className="mt-2 space-y-1 border-t border-surface-border pt-2">
                {hdRows.map((row, index) => {
                  const device = hdDevices.find((entry) => entry.pairingId === row.pairingId);
                  const category = findCategoryById(contentCategories, row.categoryId);
                  const matchedPlaylist =
                    row.playlistKey && category
                      ? category.playlists.find(
                          (playlist) => playlist.playlistKey === row.playlistKey,
                        )
                      : undefined;
                  const program = row.playlistKey
                    ? namedPlaylistDisplayLabel(
                        matchedPlaylist ?? {
                          name: row.playlistKey,
                          playlistKey: row.playlistKey,
                        },
                      )
                    : null;
                  const screen = buildDeploymentScreens(hdRows.length)[index];
                  return (
                    <p key={row.id}>
                      <span className="font-medium text-content-primary">
                        {screen?.label ?? `Device ${index + 1} · Screen ${index + 1}`}:
                      </span>{' '}
                      {device?.deviceName || device?.serialNumber || '—'} ·{' '}
                      {category ? paletteLabel(category) : '—'}
                      {program ? ` · ${program}` : ''}
                    </p>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 px-4"
          disabled={step === 1 || isSubmitting}
          onClick={() => setStep((current) => Math.max(1, current - 1))}
        >
          Back
        </Button>
        {step < TOTAL_STEPS ? (
          <Button
            type="button"
            size="sm"
            className="h-9 px-4"
            disabled={!canGoNext()}
            onClick={() => setStep((current) => Math.min(TOTAL_STEPS, current + 1))}
          >
            Next
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            className="h-9 px-4"
            disabled={isSubmitting || !canGoNext()}
            onClick={() => void handleDeploy()}
          >
            {isSubmitting ? 'Deploying…' : 'Register deployment'}
          </Button>
        )}
      </div>
    </div>
  );
}

export type { DeviceInventoryItem };
