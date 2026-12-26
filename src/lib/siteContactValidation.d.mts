export interface SiteContactValidationInput {
  ownerName?: string | null;
  ownerEmail?: string | null;
  ownerPhone?: string | null;
  smsAlertsEnabled?: boolean;
  facilityAddress?: string | null;
  facilityCity?: string | null;
  facilityState?: string | null;
  facilityZip?: string | null;
  timezone?: string | null;
}

export function isSiteContactValid(
  contact: SiteContactValidationInput,
  options?: { requireEmailFormat?: boolean },
): boolean;
