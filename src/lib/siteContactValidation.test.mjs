import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isSiteContactValid } from './siteContactValidation.mjs';

const complete = {
  ownerName: 'Alex Morgan',
  ownerEmail: 'alex@acmegym.com',
  ownerPhone: '',
  smsAlertsEnabled: false,
  facilityAddress: '123 Main Street',
  facilityCity: 'Jacksonville',
  facilityState: 'FL',
  facilityZip: '32256',
  timezone: 'America/New_York',
};

describe('site contact SMS validation', () => {
  it('rejects SMS enabled with an empty phone', () => {
    assert.equal(
      isSiteContactValid({ ...complete, smsAlertsEnabled: true, ownerPhone: '  ' }),
      false,
    );
  });

  it('accepts SMS disabled with an empty phone', () => {
    assert.equal(isSiteContactValid(complete), true);
  });

  it('still requires the contact email when SMS is off', () => {
    assert.equal(
      isSiteContactValid({ ...complete, ownerEmail: '', smsAlertsEnabled: false }),
      false,
    );
  });

  it('accepts SMS enabled when a phone is present', () => {
    assert.equal(
      isSiteContactValid({
        ...complete,
        smsAlertsEnabled: true,
        ownerPhone: '+15555550100',
      }),
      true,
    );
  });
});
