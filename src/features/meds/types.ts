/** Who a medicine is for. The app starts with a mother and a baby; more people can be added. */
export type PersonKind = 'mother' | 'baby' | 'other';

export interface Person {
  id: string;
  name: string;
  kind: PersonKind;
  /** YYYY-MM-DD, or null when not given. */
  birthDate: string | null;
}

/** When to take it relative to food, as the label says ("sesudah makan" = after). */
export type FoodTiming = 'after' | 'before' | 'with' | 'any';

export interface Med {
  id: string;
  personId: string;
  /** As printed on the label, e.g. "Dexketoprofen 25 mg tab". */
  name: string;
  /** What it is for, in plain words ("pain relief after the C-section"). */
  purpose: string;
  /** One dose as people say it: "1 tablet", "1 ml", "0,3 ml". */
  dose: string;
  /** Times a day from the label ("3 x sehari" = 3). */
  timesPerDay: number;
  /** Clock times of the doses, "HH:MM", sorted. Empty for an as-needed medicine without a fixed time. */
  times: string[];
  /** Only when needed ("jika nyeri"): reminders still fire at its times, worded as "only if needed". */
  asNeeded: boolean;
  /** Why it is as-needed, from the label ("jika nyeri" = if in pain). */
  asNeededReason: string;
  food: FoodTiming;
  /** Chew it ("dikunyah"). */
  chew: boolean;
  /** Finish the whole course ("habiskan", antibiotics). */
  mustFinish: boolean;
  /** Units left (tablets, or null for a bottle nobody counts). Each dose taken subtracts `unitsPerDose`. */
  remaining: number | null;
  unitsPerDose: number;
  /** Another medicine this one alternates with ("diminum gantian"): its times sit halfway between that one's. */
  alternateWith: string | null;
  notes: string;
  active: boolean;
  /**
   * Earlier plans, oldest first: `times` were the clock times of every dose before `until` (ms). Keeps past doses where they
   * were when the plan moves (a late dose shifts the rest of the day), so history and "missed" stay true.
   */
  planHistory: PlanChange[];
  /** Label photo on the phone, or null. */
  photoUri: string | null;
  createdAt: number;
}

export interface PlanChange {
  until: number;
  times: string[];
}

export type DoseStatus = 'taken' | 'skipped';

export interface DoseLog {
  id: string;
  medId: string;
  /** The planned time this dose belongs to (ms), or null for one taken outside the plan. */
  slotAt: number | null;
  /** When it was marked (ms). */
  at: number;
  status: DoseStatus;
}

/** A planned dose and what happened to it. */
export interface Slot {
  medId: string;
  personId: string;
  at: number;
  log: DoseLog | null;
}
