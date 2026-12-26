export const CARD_RECOVERY_REVOKE_WARNING =
  'When the replacement card successfully claims credentials, the old card’s API token is revoked immediately and that player can no longer authenticate.';

/** Keep the green success confirmation visible, then restore the idle panel. */
export const CARD_RECOVERY_SUCCESS_VISIBLE_MS = 15 * 60 * 1000;

export function cardRecoveryDisplayStatus(status, nowMs = Date.now()) {
  if (status?.state !== 'used' || !status.usedAt) return status;
  const usedAtMs = Date.parse(status.usedAt);
  if (Number.isNaN(usedAtMs)) return status;
  if (nowMs - usedAtMs < CARD_RECOVERY_SUCCESS_VISIBLE_MS) return status;
  return {
    ...status,
    state: 'none',
    allowed: false,
  };
}

export function normalizeCardRecoveryStatus(input, errorMessage) {
  if (errorMessage) {
    return {
      state: 'error',
      allowed: false,
      grantId: null,
      approvedAt: null,
      approvedByUserId: null,
      expiresAt: null,
      usedAt: null,
      cancelledAt: null,
      claimedFromIp: null,
      errorMessage,
    };
  }

  const state = input?.state ?? 'none';
  return {
    state,
    allowed: Boolean(input?.allowed && state === 'allowed'),
    grantId: input?.grantId ?? null,
    approvedAt: input?.approvedAt ?? null,
    approvedByUserId: input?.approvedByUserId ?? null,
    expiresAt: input?.expiresAt ?? null,
    usedAt: input?.usedAt ?? null,
    cancelledAt: input?.cancelledAt ?? null,
    claimedFromIp: input?.claimedFromIp ?? null,
    errorMessage: null,
  };
}

export function cardRecoveryStatusHeadline(status) {
  switch (status.state) {
    case 'allowed':
      return 'Recovery allowed';
    case 'used':
      return 'Recovery used successfully';
    case 'cancelled':
      return 'Recovery cancelled';
    case 'expired':
      return 'Recovery expired';
    case 'error':
      return 'Recovery error';
    default:
      return 'Card recovery';
  }
}

export function cardRecoveryStatusDetail(status, expiresLabel) {
  switch (status.state) {
    case 'allowed':
      return [
        expiresLabel
          ? `Open until ${expiresLabel}. Insert the new startup card and reboot.`
          : 'Insert the new startup card and reboot within the approval window.',
        CARD_RECOVERY_REVOKE_WARNING,
        'This running player keeps working until that claim succeeds.',
      ].join(' ');
    case 'used':
      return [
        'A replacement card claimed a new token.',
        status.claimedFromIp ? `Claimant IP: ${status.claimedFromIp}.` : null,
        CARD_RECOVERY_REVOKE_WARNING,
      ]
        .filter(Boolean)
        .join(' ');
    case 'cancelled':
      return 'The approval window was cancelled. Allow card recovery again before a blank card can claim a token.';
    case 'expired':
      return 'The approval window expired unused. Allow card recovery again if you still need a blank card.';
    case 'error':
      return status.errorMessage ?? 'Could not load card recovery status.';
    default:
      return 'Required before a blank startup card can get a token for this serial. No new deployment.';
  }
}
