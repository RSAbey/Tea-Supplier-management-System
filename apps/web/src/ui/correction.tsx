import { useMutation, useQueryClient } from '@tanstack/react-query';
import { gramsToKg, type DeliveryView } from '@tea/shared';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { Breakdown } from './breakdown.tsx';
import { Button, Dialog, ErrorNote, Field } from './ui.tsx';
import { parseWeight, WeightFields, type WeightText } from './weight-fields.tsx';

export function CorrectionDialog({ delivery, onClose }: { delivery: DeliveryView; onClose: () => void }) {
  const client = useQueryClient();
  const w = delivery.weights!;
  const [text, setText] = useState<WeightText>({
    kg: String(gramsToKg(w.grossGrams)),
    sacks: String(w.sackCount),
    water: String(gramsToKg(w.waterGrams)),
    waterUnit: 'kg',
    unfit: String(gramsToKg(w.unfitGrams)),
    unfitUnit: 'kg',
  });
  const [reason, setReason] = useState('');
  const weight = parseWeight(text);
  const save = useMutation({
    mutationFn: () => api.post(`/deliveries/${delivery.id}/correct`, { revision: delivery.revision, ...weight, reason }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['deliveries'] });
      onClose();
    },
  });
  return (
    <Dialog title={`Correct the weight for ${delivery.supplierName}`} onClose={onClose}>
      <div className="mb-5 rounded-lg bg-page p-4">
        <Breakdown delivery={delivery} />
      </div>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <WeightFields value={text} onChange={setText} />
        <Field label="Why is it being corrected?" hint="The supplier will see this. The old figures are kept in the record." required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-3">
          <Button tone="plain" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!weight || save.isPending}>
            Save correction
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
