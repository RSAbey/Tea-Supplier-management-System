import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { PersonView } from '@tea/shared';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { useDashboard } from '../lib/factory.ts';
import { usePeople } from '../lib/people.ts';
import { emptyPerson, PersonActions, PersonFields } from '../ui/people.tsx';
import { Button, Card, Empty, ErrorNote, fieldErrors, Loading, PageTitle, Table } from '../ui/ui.tsx';

export function Staff() {
  const { factory } = useDashboard();
  const client = useQueryClient();
  const [person, setPerson] = useState(emptyPerson);
  const staff = usePeople<PersonView>('staff', factory.id);
  const add = useMutation({
    mutationFn: () => api.post('/staff', { ...person, factoryId: factory.id }),
    onSuccess: async () => {
      setPerson(emptyPerson);
      await client.invalidateQueries({ queryKey: ['staff'] });
    },
  });
  return (
    <>
      <PageTitle title={`Staff at ${factory.name}`} />
      <Card className="mb-6">
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            add.mutate();
          }}
        >
          <h2 className="text-lg font-bold">Add a staff member</h2>
          <PersonFields value={person} onChange={setPerson} errors={fieldErrors(add.error)} />
          <ErrorNote error={add.error} />
          <div>
            <Button type="submit" disabled={add.isPending}>
              Add staff member
            </Button>
          </div>
        </form>
      </Card>
      <ErrorNote error={staff.error} />
      {staff.isPending && <Loading />}
      {staff.items?.length === 0 && <Empty>No staff yet.</Empty>}
      {!!staff.items?.length && (
        <Table head={['Name', 'Mobile', 'Account', 'Action']}>
          {staff.items.map((s) => (
            <tr key={s.id}>
              <td className="font-semibold">{s.name}</td>
              <td className="tabular-nums">{s.mobile}</td>
              <td>{!s.active ? 'Off' : s.mustChangePassword ? 'Has not signed in' : 'Active'}</td>
              <td>
                <PersonActions person={s} listKey="staff" />
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
