import { callModel, extractJson } from '@/features/ai/call';
import type { ImagePart } from '@/features/ai/types';

import { newId } from './repo';
import { evenTimes, normalizeTimes } from './schedule';
import type { FoodTiming, Med, Person } from './types';

/** What the model read on one label, before the person checks it. */
export interface ScannedMed {
  patient: 'mother' | 'baby' | 'other' | 'unknown';
  name: string;
  purpose: string;
  dose: string;
  unitsPerDose: number;
  timesPerDay: number;
  asNeeded: boolean;
  asNeededReason: string;
  food: FoodTiming;
  chew: boolean;
  mustFinish: boolean;
  quantity: number | null;
  /** Anything on the label worth repeating (e.g. "anti jamur"). */
  notes: string;
  /** The model could not read part of it: ask for a sharper photo. */
  unclear: boolean;
}

const FOODS: readonly FoodTiming[] = ['after', 'before', 'with', 'any'];

export function scanPrompt(locale: 'id' | 'en'): string {
  const lang = locale === 'id' ? 'Indonesian (Bahasa Indonesia)' : 'English';
  return [
    'You read photos of pharmacy labels on medicine packs (often from Indonesian hospitals and pharmacies) and return only JSON.',
    'Each photo may show one label; a label may be blurry. Never guess a medicine name you cannot read: set "unclear": true and leave the name empty.',
    'Indonesian label words: "3 X SEHARI 1 TABLET" = 3 times a day, 1 tablet each; "SESUDAH MAKAN" = after food; "SEBELUM MAKAN" = before food;',
    '"JIKA NYERI" / "BILA PERLU" = only when needed (pain / as needed); "DIKUNYAH" = chew; "HABISKAN" = finish the whole course;',
    '"Banyak: 10.00" = quantity dispensed (10); "Ny." = mother (adult woman); "By. Ny." = the baby of that mother; "Tgl Lahir" = birth date.',
    'For the patient: "mother" when the label names an adult woman (Ny.), "baby" for "By." or a birth date within the last year or a pediatrician (Sp. A), else "other" or "unknown".',
    `Write "purpose" (what this medicine is generally for, max 12 words) and "notes" in ${lang}. Keep "name" exactly as printed (drug and strength).`,
    'Shape: {"meds":[{"patient":"mother|baby|other|unknown","name":"","purpose":"","dose":"1 tablet","unitsPerDose":1,"timesPerDay":3,',
    '"asNeeded":false,"asNeededReason":"","food":"after|before|with|any","chew":false,"mustFinish":false,"quantity":10,"notes":"","unclear":false}]}',
    'For liquids, dose is like "1 ml" and unitsPerDose is 1 with quantity null (a bottle). Return one entry per label, nothing else.',
  ].join('\n');
}

const str = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : fallback);

export function parseScan(raw: unknown): ScannedMed[] {
  if (typeof raw !== 'object' || raw === null || !Array.isArray((raw as { meds?: unknown }).meds)) return [];
  return ((raw as { meds: unknown[] }).meds)
    .filter((m): m is Record<string, unknown> => typeof m === 'object' && m !== null)
    .map((m) => {
      const patient = str(m.patient);
      const food = str(m.food);
      return {
        patient: patient === 'mother' || patient === 'baby' || patient === 'other' ? patient : 'unknown',
        name: str(m.name, 120),
        purpose: str(m.purpose),
        dose: str(m.dose, 60) || '1',
        unitsPerDose: num(m.unitsPerDose, 1),
        timesPerDay: Math.min(12, Math.round(num(m.timesPerDay, 1))),
        asNeeded: m.asNeeded === true,
        asNeededReason: str(m.asNeededReason, 60),
        food: (FOODS as readonly string[]).includes(food) ? (food as FoodTiming) : 'any',
        chew: m.chew === true,
        mustFinish: m.mustFinish === true,
        quantity: typeof m.quantity === 'number' && Number.isFinite(m.quantity) && m.quantity > 0 ? m.quantity : null,
        notes: str(m.notes, 300),
        unclear: m.unclear === true || str(m.name) === '',
      } satisfies ScannedMed;
    });
}

/** Sends the label photos to the person's AI provider and returns what it read, one entry per label. */
export async function scanLabels(images: ImagePart[], locale: 'id' | 'en', signal?: AbortSignal): Promise<ScannedMed[]> {
  const reply = await callModel(
    {
      system: scanPrompt(locale),
      messages: [{ role: 'user', content: `Read these ${images.length} label photo(s). JSON only.`, images }],
      maxTokens: 2000,
      fast: true,
    },
    { signal },
  );
  return parseScan(extractJson(reply.text));
}

/** A scanned label as a medicine to review: the person it is for, evenly spread times from 08:00. */
export function scannedToMed(s: ScannedMed, people: readonly Person[], photoUri: string | null): Med {
  const byKind = (kind: Person['kind']) => people.find((p) => p.kind === kind)?.id;
  const personId = (s.patient !== 'unknown' && byKind(s.patient)) || people[0]?.id || '';
  return {
    id: newId(),
    personId,
    name: s.name,
    purpose: s.purpose,
    dose: s.dose,
    timesPerDay: s.timesPerDay,
    times: normalizeTimes(evenTimes(s.timesPerDay, '08:00')),
    asNeeded: s.asNeeded,
    asNeededReason: s.asNeededReason,
    food: s.food,
    chew: s.chew,
    mustFinish: s.mustFinish,
    remaining: s.quantity,
    unitsPerDose: s.unitsPerDose,
    alternateWith: null,
    notes: s.notes,
    active: true,
    photoUri,
    createdAt: Date.now(),
    planHistory: [],
  };
}
