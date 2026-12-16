import { CheckIcon, CopySimpleIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { copyText } from '../../lib/copyText';

const COPIED_MS = 1500;

/** `label` names the copied value in the toast, such as "object ID". */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <button type="button" className="copy" aria-label={`Copy ${label}`} data-copied={copied || undefined}
      onClick={async () => setCopied(await copyText(value, label))}>
      <CopySimpleIcon className="copy-idle" />
      <CheckIcon className="copy-done" weight="bold" />
    </button>
  );
}
