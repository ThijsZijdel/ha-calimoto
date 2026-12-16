import { CodeIcon, MotorcycleIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { formatDateTime } from '../lib/format';
import type { Bike } from '../types';
import { CopyField, Field, FieldList } from './FieldList';
import { RecordDialog } from './RecordDialog';

export function BikeList({ bikes }: { bikes: Bike[] }) {
  return (
    <section aria-labelledby="bikes-heading">
      <h2 id="bikes-heading">Bikes</h2>
      {bikes.length === 0 ? (
        <p className="muted">No bikes on this account. Add one in the Calimoto app and export again.</p>
      ) : (
        <ul className="bikes">
          {bikes.map((bike) => (
            <BikeCard key={bike.objectId} bike={bike} />
          ))}
        </ul>
      )}
    </section>
  );
}

function BikeCard({ bike }: { bike: Bike }) {
  const [pictureFailed, setPictureFailed] = useState(false);
  const name = `${bike.brand} ${bike.model}`;

  return (
    <li className="card bike">
      {bike.picture && !pictureFailed ? (
        <img
          className="bike-picture"
          src={bike.picture.url}
          alt={`${name}, ${bike.nickName}`}
          width={640}
          height={400}
          referrerPolicy="no-referrer"
          onError={() => setPictureFailed(true)}
        />
      ) : (
        <p className="bike-picture bike-picture-empty">
          <MotorcycleIcon size={40} weight="light" />
          {bike.picture ? 'Picture failed to load' : 'No picture uploaded'}
        </p>
      )}
      <header className="card-header">
        <h3>{name}</h3>
        <RecordDialog title={`${name}, raw record`} record={bike}>
          <button type="button" className="button"><CodeIcon />Raw</button>
        </RecordDialog>
      </header>
      <FieldList>
        <Field label="Nickname">{bike.nickName}</Field>
        <Field label="Type">{bike.type}</Field>
        <Field label="Color">{bike.color}</Field>
        <Field label="Build year">{bike.buildYear}</Field>
        <Field label="Added">{formatDateTime(bike.timeCreated.iso)}</Field>
        <Field label="Created">{formatDateTime(bike.createdAt)}</Field>
        <Field label="Updated">{formatDateTime(bike.updatedAt)}</Field>
        <Field label="Device">{bike.device}</Field>
        <CopyField label="Object ID" value={bike.objectId} />
        <CopyField label="Picture file" value={bike.picture?.name} />
      </FieldList>
    </li>
  );
}
