import { CodeIcon, XIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { RecordDialog } from './RecordDialog';
import { Tip } from './ui/Tip';

interface DetailHeaderProps {
  title: string;
  /** Shown above the title. */
  children: ReactNode;
  record: object;
  onClose: () => void;
}

export function DetailHeader({ title, children, record, onClose }: DetailHeaderProps) {
  return (
    <header className="detail-header">
      <div className="detail-meta">
        {children}
        <span className="detail-actions">
          <RecordDialog title={`${title}, raw record`} record={record}>
            <button type="button" className="button"><CodeIcon />Raw</button>
          </RecordDialog>
          <Tip label="Back to the export summary">
            <button type="button" className="icon-button" aria-label="Clear selection" onClick={onClose}><XIcon /></button>
          </Tip>
        </span>
      </div>
      <h2>{title}</h2>
    </header>
  );
}
