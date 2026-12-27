import type { ReactNode } from 'react';
import { MISSING } from '../lib/format';
import { CopyButton } from './ui/CopyButton';

export function FieldList({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <>
      {title && <h3 className="fields-title">{title}</h3>}
      <dl className="fields">{children}</dl>
    </>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field">
      <dt>{label}</dt>
      <dd>{children ?? MISSING}</dd>
    </div>
  );
}

/** A field for identifiers and file names, which are shown to be copied. */
export function CopyField({ label, value }: { label: string; value: string | undefined }) {
  return (
    <div className="field">
      <dt>{label}</dt>
      <dd className="field-copy">
        {value ? (
          <>
            <span>{value}</span>
            <CopyButton value={value} label={label} />
          </>
        ) : MISSING}
      </dd>
    </div>
  );
}
