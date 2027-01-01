import { useMutation, useQueryClient } from '@tanstack/react-query';
import { gramsToKg, parseKg, type FactoryView, type GeoPoint } from '@tea/shared';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { useDashboard } from '../lib/factory.ts';
import { MapPicker } from '../ui/map.tsx';
import { Button, Card, Done, ErrorNote, Field, fieldErrors, PageTitle } from '../ui/ui.tsx';

const START: GeoPoint = { lat: 6.26, lng: 80.54 };

export function FactoryForm({ title }: { title: string }) {
  const client = useQueryClient();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [location, setLocation] = useState<GeoPoint | null>(null);
  const add = useMutation({
    mutationFn: () => api.post<FactoryView>('/factories', { name, code, location }),
    onSuccess: async () => {
      setName('');
      setCode('');
      setLocation(null);
      await client.invalidateQueries({ queryKey: ['factories'] });
    },
  });
  const errors = fieldErrors(add.error);
  return (
    <Card>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate();
        }}
      >
        <h2 className="text-lg font-bold">{title}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required error={errors['name']} value={name} onChange={(e) => setName(e.target.value)} />
          <Field label="Short code" hint="2 to 5 letters. Member numbers start with it" required error={errors['code']} value={code} onChange={(e) => setCode(e.target.value)} />
        </div>
        <p className="text-sm text-muted">Click the map at the factory.</p>
        <MapPicker centre={START} points={location ? [{ name: name || 'Factory', location }] : []} onPick={setLocation} />
        <ErrorNote error={add.error} />
        <div>
          <Button type="submit" disabled={!location || add.isPending}>
            Add factory
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Settings({ factory }: { factory: FactoryView }) {
  const client = useQueryClient();
  const s = factory.settings;
  const [sack, setSack] = useState(String(gramsToKg(s.sackWeightGrams)));
  const [limit, setLimit] = useState(String(gramsToKg(s.toleranceGrams)));
  const [percent, setPercent] = useState(String(s.toleranceBasisPoints / 100));
  const [distance, setDistance] = useState(String(s.suggestWithinMetres / 1000));
  const [near, setNear] = useState(String(s.nearMetres / 1000));
  const toMetres = (km: string) => (/^\d{1,2}(\.\d{1,3})?$/.test(km) ? Math.round(Number(km) * 1000) : null);
  const body = {
    sackWeightGrams: parseKg(sack),
    toleranceGrams: parseKg(limit),
    toleranceBasisPoints: /^\d{1,2}(\.\d{1,2})?$/.test(percent) ? Math.round(Number(percent) * 100) : null,
    suggestWithinMetres: toMetres(distance),
    nearMetres: toMetres(near),
  };
  const save = useMutation({
    mutationFn: () => api.put(`/factories/${factory.id}/settings`, body),
    onSuccess: () => client.invalidateQueries({ queryKey: ['factories'] }),
  });
  const errors = fieldErrors(save.error);
  return (
    <Card>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <h2 className="text-lg font-bold">Rules for {factory.name}</h2>
        <p className="text-muted">New rules apply to leaf weighed from now on. Earlier bills do not change.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Weight of one sack (kg)" error={errors['sackWeightGrams']} value={sack} onChange={(e) => setSack(e.target.value)} />
          <Field label="Collectors are suggested within (km)" error={errors['suggestWithinMetres']} value={distance} onChange={(e) => setDistance(e.target.value)} />
          <Field label="Tell suppliers when the collector is within (km)" error={errors['nearMetres']} value={near} onChange={(e) => setNear(e.target.value)} />
          <Field label="Weights may differ by (kg)" error={errors['toleranceGrams']} value={limit} onChange={(e) => setLimit(e.target.value)} />
          <Field label="Or by this share of the load (%)" hint="The larger of the two applies. 0 turns this off" error={errors['toleranceBasisPoints']} value={percent} onChange={(e) => setPercent(e.target.value)} />
        </div>
        <ErrorNote error={save.error} />
        {save.isSuccess && <Done>Rules saved.</Done>}
        <div>
          <Button type="submit" disabled={Object.values(body).includes(null) || save.isPending}>
            Save rules
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function Factories() {
  const { factory } = useDashboard();
  return (
    <>
      <PageTitle title="Factories" />
      <div className="flex flex-col gap-6">
        <Settings factory={factory} />
        <FactoryForm title="Add another factory" />
      </div>
    </>
  );
}
