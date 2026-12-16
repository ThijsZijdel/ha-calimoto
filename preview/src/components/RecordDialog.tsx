import { CopySimpleIcon, XIcon } from '@phosphor-icons/react';
import { Dialog } from 'radix-ui';
import type { ReactElement } from 'react';
import { copyText } from '../lib/copyText';
import { Popconfirm } from './ui/Popconfirm';

interface RecordDialogProps {
  title: string;
  record: object;
  /** What the record gives away. When set, copying it asks for confirmation first. */
  sensitive?: string;
  /** The button that opens the dialog. */
  children: ReactElement;
}

export function RecordDialog({ title, record, sensitive, children }: RecordDialogProps) {
  const json = JSON.stringify(record, null, 2);
  const copy = () => void copyText(json, title);

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{children}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="dialog" aria-describedby={undefined}>
          <header className="dialog-header">
            <Dialog.Title>{title}</Dialog.Title>
            {sensitive ? (
              <Popconfirm title="Copy personal data?" description={sensitive} confirmLabel="Copy" onConfirm={copy}>
                <button type="button" className="button"><CopySimpleIcon />Copy</button>
              </Popconfirm>
            ) : (
              <button type="button" className="button" onClick={copy}><CopySimpleIcon />Copy</button>
            )}
            <Dialog.Close className="icon-button" aria-label="Close"><XIcon /></Dialog.Close>
          </header>
          <pre tabIndex={0}>{json}</pre>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
