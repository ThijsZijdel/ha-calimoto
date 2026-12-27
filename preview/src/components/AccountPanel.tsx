import { CheckCircleIcon, CodeIcon, WarningIcon } from '@phosphor-icons/react';
import { formatBoolean, formatDateTime, MISSING } from '../lib/format';
import type { Account, Purchase } from '../types';
import { CopyField, Field, FieldList } from './FieldList';
import { RecordDialog } from './RecordDialog';

export function AccountPanel({ account }: { account: Account }) {
  const purchases = account.purchaseInfo ?? [];
  return (
    <div className="columns">
      <section className="card" aria-labelledby="profile-heading">
        <header className="card-header">
          <h2 id="profile-heading">Profile</h2>
          <RecordDialog title="account.json" record={account}
            sensitive="This includes your email address, birth year and order IDs.">
            <button type="button" className="button"><CodeIcon />Raw</button>
          </RecordDialog>
        </header>
        <FieldList>
          <Field label="Display name">{account.usernameDisplay}</Field>
          <Field label="Username">{account.username}</Field>
          <Field label="Email">
            {account.email ?? MISSING}{' '}
            {account.emailVerified !== undefined && <span className={account.emailVerified ? 'badge badge-good' : 'badge badge-bad'}>
              {account.emailVerified ? <CheckCircleIcon weight="fill" /> : <WarningIcon weight="fill" />}
              {account.emailVerified ? 'Verified' : 'Not verified'}
            </span>}
          </Field>
          <Field label="Member since">{formatDateTime(account.createdAt)}</Field>
          <Field label="Updated">{formatDateTime(account.updatedAt)}</Field>
          <Field label="Language">{account.language}</Field>
          <Field label="Registered via">{account.registeredVia}</Field>
          <Field label="Birth year">{account.birthYear}</Field>
          <Field label="Gender">{account.gender}</Field>
          <Field label="Newsletter">{formatBoolean(account.newsletter)}</Field>
          <Field label="Subscriber">{formatBoolean(account.isSubscriber)}</Field>
          <Field label="Has app">{formatBoolean(account.hasApp)}</Field>
          <Field label="Last trial">{formatDateTime(account.lastTrial?.iso)}</Field>
          <CopyField label="Object ID" value={account.objectId} />
          <Field label="Bike pointers">
            {account.bikes?.map((bike) => `${bike.className}/${bike.objectId}`).join(', ') || 'None'}
          </Field>
        </FieldList>
      </section>

      <section className="card" aria-labelledby="premium-heading">
        <h2 id="premium-heading">Premium</h2>
        {purchases.length === 0 && <p className="muted">No purchases on this account.</p>}
        {purchases.map((purchase) => (
          <PurchaseDetails key={purchase.purchaseId} purchase={purchase} />
        ))}
      </section>
    </div>
  );
}

function PurchaseDetails({ purchase }: { purchase: Purchase }) {
  const expiration = formatDateTime(purchase.expiration?.iso);
  const active = purchase.expiration && Date.parse(purchase.expiration.iso) > Date.now();
  return (
    <div className="purchase">
      {expiration !== MISSING && <p className={active ? 'expiry expiry-active' : 'expiry expiry-lapsed'}>
        {active ? <CheckCircleIcon weight="fill" /> : <WarningIcon weight="fill" />}
        {active ? 'Active until' : 'Expired on'} {expiration}
      </p>}
      <FieldList>
        <Field label="Purchase type">{purchase.purchaseType}</Field>
        <Field label="Premium type">{purchase.premiumType}</Field>
        <Field label="Period">{purchase.periodType}</Field>
        <Field label="Device">{purchase.device}</Field>
        <Field label="Sandbox">{formatBoolean(purchase.sandbox)}</Field>
        <CopyField label="Order ID" value={purchase.recurringOrderId} />
        <CopyField label="Purchase ID" value={purchase.purchaseId} />
      </FieldList>
    </div>
  );
}
