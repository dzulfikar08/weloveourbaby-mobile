import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Field } from '@/components/Input';
import { Card, Screen } from '@/components/Screen';
import { Segmented } from '@/components/Segmented';
import { useMeds } from '@/features/meds/MedsProvider';
import { newId } from '@/features/meds/repo';
import type { Person, PersonKind } from '@/features/meds/types';

const KINDS: PersonKind[] = ['mother', 'baby', 'other'];

export default function PeopleScreen() {
  const { t } = useTranslation('settings');
  const { people, savePerson, deletePerson, meds } = useMeds();
  const [edits, setEdits] = useState<Record<string, Person>>({});
  const [toDelete, setToDelete] = useState<Person | null>(null);

  const value = (p: Person) => edits[p.id] ?? p;
  const change = (p: Person, patch: Partial<Person>) => setEdits((e) => ({ ...e, [p.id]: { ...value(p), ...patch } }));
  const commit = (p: Person) => {
    const v = edits[p.id];
    if (!v || !v.name.trim()) return;
    const birthDate = v.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(v.birthDate) ? v.birthDate : null;
    void savePerson({ ...v, birthDate });
  };

  return (
    <>
      <Screen>
        {people.map((p) => {
          const v = value(p);
          const count = meds.filter((m) => m.personId === p.id).length;
          return (
            <Card key={p.id}>
              <Field label={t('people.name')} value={v.name} onChangeText={(name) => change(p, { name })} onEndEditing={() => commit(p)} />
              <Segmented
                options={KINDS.map((k) => ({ value: k, label: t(`people.kind.${k}`) }))}
                value={v.kind}
                onChange={(kind) => {
                  const next = { ...v, kind };
                  setEdits((e) => ({ ...e, [p.id]: next }));
                  void savePerson(next);
                }}
              />
              <Field
                label={t('people.birthDate')}
                hint={t('people.birthDateHint')}
                value={v.birthDate ?? ''}
                placeholder="2026-12-15"
                onChangeText={(birthDate) => change(p, { birthDate })}
                onEndEditing={() => commit(p)}
                keyboardType="numbers-and-punctuation"
              />
              <Button label={t('people.delete', { count })} variant="ghost" icon="trash-outline" onPress={() => setToDelete(p)} />
            </Card>
          );
        })}
        <Button label={t('people.add')} icon="person-add-outline" variant="secondary" onPress={() => void savePerson({ id: newId(), name: t('people.newName'), kind: 'other', birthDate: null })} />
      </Screen>
      <ConfirmDialog
        visible={!!toDelete}
        title={t('people.deleteTitle', { name: toDelete?.name ?? '' })}
        message={t('people.deleteBody')}
        confirmLabel={t('people.deleteConfirm')}
        destructive
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          const p = toDelete;
          setToDelete(null);
          if (p) void deletePerson(p.id);
        }}
      />
    </>
  );
}
