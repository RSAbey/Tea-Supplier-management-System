import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { PersonView } from '@tea/shared';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import { Button, Dialog, ErrorNote, Field } from './ui.tsx';

export const emptyPerson = { name: '', nic: '', mobile: '' };

export function PersonFields(props: {
  value: typeof emptyPerson;
  onChange: (value: typeof emptyPerson) => void;
  errors: Record<string, string>;
}) {
  const input = (key: keyof typeof emptyPerson) => ({
    value: props.value[key],
    error: props.errors[key],
    required: true,
    onChange: (e: { target: { value: string } }) => props.onChange({ ...props.value, [key]: e.target.value }),
  });
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="Full name" {...input('name')} />
      <Field label="NIC number" hint="Becomes the first password" {...input('nic')} />
      <Field label="Mobile number" hint="Used to sign in" inputMode="tel" {...input('mobile')} />
    </div>
  );
}

/** Reset password and turn an account on or off. Both ask first. */
export function PersonActions({ person, listKey }: { person: PersonView; listKey: string }) {
  const client = useQueryClient();
  const [asking, setAsking] = useState<'reset' | 'active' | null>(null);
  const act = useMutation({
    mutationFn: () =>
      asking === 'reset'
        ? api.post(`/users/${person.id}/reset-password`)
        : api.patch(`/users/${person.id}/active`, { active: !person.active }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: [listKey] });
      setAsking(null);
    },
  });
  const text = {
    reset: {
      title: `Reset the password for ${person.name}?`,
      body: 'Check who is asking first. Their NIC becomes a temporary password for 7 days, and they are signed out everywhere.',
      action: 'Reset password',
    },
    active: person.active
      ? { title: `Stop ${person.name} from signing in?`, body: 'Their records stay. You can turn the account on again.', action: 'Turn off' }
      : { title: `Let ${person.name} sign in again?`, body: 'Their old password will work.', action: 'Turn on' },
  };
  return (
    <div className="flex flex-wrap gap-2">
      <Button tone="plain" onClick={() => setAsking('reset')}>
        Reset password
      </Button>
      <Button tone="plain" onClick={() => setAsking('active')}>
        {person.active ? 'Turn off' : 'Turn on'}
      </Button>
      {asking && (
        <Dialog title={text[asking].title} onClose={() => setAsking(null)}>
          <p className="mb-4">{text[asking].body}</p>
          <ErrorNote error={act.error} />
          <div className="mt-4 flex justify-end gap-3">
            <Button tone="plain" onClick={() => setAsking(null)}>
              Cancel
            </Button>
            <Button disabled={act.isPending} onClick={() => act.mutate()}>
              {text[asking].action}
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
