import { buildSlots, intervalHours, lastTaken, slotState } from './schedule';
import type { DoseLog, Med, Person } from './types';

const HOUR = 3_600_000;

const clock = (ms: number) => {
  const d = new Date(ms);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
  return `${day} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

function ageText(birth: string | null, now: number): string {
  if (!birth) return '';
  const b = new Date(`${birth}T00:00:00`).getTime();
  if (!Number.isFinite(b)) return '';
  const days = Math.floor((now - b) / (24 * HOUR));
  if (days < 0) return '';
  if (days < 60) return `, ${days} days old`;
  if (days < 730) return `, ${Math.floor(days / 30.4)} months old`;
  return `, ${Math.floor(days / 365.25)} years old`;
}

/**
 * The plan as plain text for the model: who, which medicines, the label rules, the times, what was marked in the last day and what
 * is planned next. The model answers "what should she take now" from this, never from memory.
 */
export function describePlan(people: readonly Person[], meds: readonly Med[], logs: readonly DoseLog[], now: number): string {
  const lines: string[] = [`Now: ${clock(now)} (phone local time).`];
  const slots = buildSlots(meds, logs, now - 24 * HOUR, now + 30 * HOUR, now);
  for (const person of people) {
    const own = meds.filter((m) => m.personId === person.id);
    lines.push('', `## ${person.name} (${person.kind}${ageText(person.birthDate, now)})`);
    if (own.length === 0) lines.push('No medicines.');
    for (const m of own) {
      const rules = [
        `${m.dose}, ${m.timesPerDay}x a day (every ${intervalHours(m.timesPerDay)} h)`,
        m.asNeeded ? `only when needed${m.asNeededReason ? ` (${m.asNeededReason})` : ''}` : 'regular',
        m.food !== 'any' ? `${m.food} food` : '',
        m.chew ? 'chew' : '',
        m.mustFinish ? 'must finish the course' : '',
        m.remaining !== null ? `${m.remaining} left` : '',
        m.alternateWith ? `alternates with ${meds.find((o) => o.id === m.alternateWith)?.name ?? '?'}` : '',
        m.active ? '' : 'STOPPED',
      ].filter(Boolean);
      const last = lastTaken(logs, m.id);
      lines.push(
        `- ${m.name}${m.purpose ? ` — ${m.purpose}` : ''}. Rules: ${rules.join('; ')}. Times: ${m.times.join(', ') || 'none'}. Last taken: ${last ? clock(last) : 'not recorded'}.${m.notes ? ` Notes: ${m.notes}` : ''}`,
      );
    }
  }
  const recent = slots.filter((s) => s.at <= now + 30 * 60_000);
  const upcoming = slots.filter((s) => s.at > now + 30 * 60_000).slice(0, 12);
  const name = (id: string) => meds.find((m) => m.id === id)?.name ?? '?';
  const who = (id: string) => people.find((p) => p.id === id)?.name ?? '?';
  lines.push('', '## Last 24 hours (planned doses)');
  for (const s of recent) lines.push(`- ${clock(s.at)} ${who(s.personId)}: ${name(s.medId)} — ${slotState(s, now)}${s.log ? ` (marked ${clock(s.log.at)})` : ''}`);
  const extra = logs.filter((l) => l.slotAt === null && l.at >= now - 24 * HOUR);
  for (const l of extra) lines.push(`- ${clock(l.at)}: ${name(l.medId)} — ${l.status} (outside the plan)`);
  lines.push('', '## Next planned doses');
  for (const s of upcoming) lines.push(`- ${clock(s.at)} ${who(s.personId)}: ${name(s.medId)}`);
  if (upcoming.length === 0) lines.push('- none planned');
  return lines.join('\n');
}

export function chatSystemPrompt(plan: string, locale: 'id' | 'en'): string {
  const lang = locale === 'id' ? 'Indonesian (casual, warm, like a helpful friend; "kamu")' : 'English';
  return [
    'You are the assistant inside WeLoveOurBaby, an app a family uses after a birth to keep track of the mother\'s and the baby\'s medicines.',
    `Answer in ${lang}, short and concrete: say which medicine, for whom, and at what clock time. Use the plan below; never invent a medicine, dose or time that is not in it.`,
    'You help them follow what the doctor and the label already say. You do not prescribe, change doses or diagnose. When the label and your general knowledge disagree, the label and their doctor win.',
    'If a dose was missed: say whether to take it now or skip based on the interval to the next one (never double up), and remind them to ask the nurse or pharmacist when unsure.',
    'For "gantian" (alternating) painkillers: each keeps its own interval and they are taken in turns, offset by half the interval.',
    'Give general recovery and newborn tips (C-section care, breastfeeding, sleep, feeding a newborn) when asked, briefly and practically.',
    'Red flags: if they mention heavy bleeding, fever, a wound that is red, swollen or leaking, severe or worsening pain, calf pain or shortness of breath, chest pain, fainting; or for the baby a fever, poor feeding, yellow skin spreading, breathing trouble, unusual sleepiness, fewer wet diapers: tell them clearly to contact their doctor or go to the hospital now.',
    'Plain text with short lines; simple lists are fine. No tables.',
    '',
    '# Current plan and log',
    plan,
  ].join('\n');
}
