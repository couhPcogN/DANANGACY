import { Fragment, type ComponentProps } from 'react';
import type { Stop, StopView } from '../types';
import { StopCard } from './StopCard';
import { TimeEditor } from './TimeEditor';

type ItineraryStopsEditorProps = {
  stops: StopView[];
  onEdit: (index: number, stop: Stop) => void;
  onRemove?: (index: number) => void;
  editing: boolean;
  editingIndex?: number;
  timeEditor: ComponentProps<typeof TimeEditor>;
};

export function ItineraryStopsEditor({
  stops,
  onEdit,
  onRemove,
  editing,
  editingIndex,
  timeEditor,
}: ItineraryStopsEditorProps) {
  return (
    <>
      {stops.map((stop, index) => (
        <Fragment key={`${stop.placeId}-${index}`}>
          <StopCard
            stop={stop}
            editing
            onPress={() => onEdit(index, stop)}
            onRemove={onRemove ? () => onRemove(index) : undefined}
          />
          {editing && editingIndex === index ? <TimeEditor {...timeEditor} /> : null}
        </Fragment>
      ))}
      {editing && editingIndex === undefined ? <TimeEditor {...timeEditor} /> : null}
    </>
  );
}
