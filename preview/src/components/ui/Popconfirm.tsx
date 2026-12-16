import { Popover } from 'radix-ui';
import { useId, type ReactElement } from 'react';

interface PopconfirmProps {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  /** The button that opens the question. */
  children: ReactElement;
}

export function Popconfirm({ title, description, confirmLabel, onConfirm, children }: PopconfirmProps) {
  const id = useId();
  return (
    <Popover.Root modal>
      <Popover.Trigger asChild>{children}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="popconfirm" role="alertdialog" aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-description`} sideOffset={8} collisionPadding={12} align="end">
          <h3 id={`${id}-title`}>{title}</h3>
          <p id={`${id}-description`} className="muted">{description}</p>
          <div className="popconfirm-actions">
            <Popover.Close className="button">Cancel</Popover.Close>
            <Popover.Close className="button button-primary" onClick={onConfirm}>{confirmLabel}</Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
