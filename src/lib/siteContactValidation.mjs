const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Shared facility-contact validation for new/edit deployment and facility forms.
 * SMS on requires a phone. SMS off still requires the contact email.
 */
export function isSiteContactValid(contact, options = {}) {
  const requireEmailFormat = options.requireEmailFormat !== false;
  const ownerName = String(contact?.ownerName ?? '').trim();
  const ownerEmail = String(contact?.ownerEmail ?? '').trim();
  const ownerPhone = String(contact?.ownerPhone ?? '').trim();
  if (!ownerName || !ownerEmail) return false;
  if (requireEmailFormat && !EMAIL_RE.test(ownerEmail)) return false;
  if (
    !String(contact?.facilityAddress ?? '').trim() ||
    !String(contact?.facilityCity ?? '').trim() ||
    !String(contact?.facilityState ?? '').trim() ||
    !String(contact?.facilityZip ?? '').trim() ||
    !String(contact?.timezone ?? '').trim()
  ) {
    return false;
  }
  if (contact?.smsAlertsEnabled && !ownerPhone) return false;
  return true;
}
