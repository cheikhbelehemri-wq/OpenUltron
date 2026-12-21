/** Scheduled tasks: a small local list that runs when the app opens. Pure, so tests can check it. */
import { redact } from './brain.ts';

export type Repeat = 'daily' | 'weekly';
export type Task = {
  id: string;
  name: string;
  instructions: string;
  /** Local time, "HH:MM". */
  time: string;
  repeat: Repeat;
  /** For weekly tasks: 0 is Sunday, 6 is Saturday. */
  day: number;
  enabled: boolean;
  /** Local date "YYYY-MM-DD" of the last run; empty when it never ran. */
  lastRun: string;
};

export const MAX_TASKS = 5;
export const TASK_NAME_CHARS = 60;
export const TASK_INSTRUCTIONS_CHARS = 500;
export const WEEKDAYS: [number, string][] = [
  [0, 'Sunday'],
  [1, 'Monday'],
  [2, 'Tuesday'],
  [3, 'Wednesday'],
  [4, 'Thursday'],
  [5, 'Friday'],
  [6, 'Saturday'],
];

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const cleanTime = (value: unknown): string =>
  typeof value === 'string' && TIME.test(value.trim()) ? value.trim() : '';

/** The local date of *now*, as "YYYY-MM-DD". */
export function dateKey(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Turn whatever was saved into safe tasks: redacted, capped, valid time, and no empty ones. */
export function normalizeTasks(value: unknown): Task[] {
  if (!Array.isArray(value)) return [];
  const out: Task[] = [];
  value.forEach((item, i) => {
    if (out.length >= MAX_TASKS || !item || typeof item !== 'object') return;
    const k = item as Record<string, unknown>;
    const raw = typeof k.instructions === 'string' ? redact(k.instructions).trim().slice(0, TASK_INSTRUCTIONS_CHARS) : '';
    if (!raw) return;
    const name = (typeof k.name === 'string' ? redact(k.name).trim() : '').slice(0, TASK_NAME_CHARS) || `Task ${out.length + 1}`;
    const repeat: Repeat = k.repeat === 'weekly' ? 'weekly' : 'daily';
    const dayRaw = typeof k.day === 'number' && Number.isFinite(k.day) ? Math.round(k.day) : 1;
    const day = repeat === 'weekly' ? Math.min(6, Math.max(0, dayRaw)) : 0;
    const lastRun = typeof k.lastRun === 'string' && DATE.test(k.lastRun) ? k.lastRun : '';
    const id = typeof k.id === 'string' && k.id ? k.id : `task-${i}-${Date.now()}`;
    out.push({ id, name, instructions: raw, time: cleanTime(k.time) || '09:00', repeat, day, enabled: k.enabled !== false, lastRun });
  });
  return out;
}

export type TaskDraft = { name: string; instructions: string; time: string; repeat: Repeat; day: number };

/** Add a task. It is cleaned and redacted like saved ones. At the limit, the list is unchanged. */
export function addTask(tasks: Task[], draft: TaskDraft, now = Date.now()): Task[] {
  if (tasks.length >= MAX_TASKS) return tasks;
  const id = `task-${now}-${tasks.length}`;
  return normalizeTasks([...tasks, { id, ...draft, enabled: true, lastRun: '' }]);
}

export function updateTask(tasks: Task[], id: string, draft: TaskDraft): Task[] {
  const next = tasks.map((t) => (t.id === id ? { ...t, ...draft } : t));
  return normalizeTasks(next.map((t) => ({ ...t, id: tasks.find((old) => old.id === t.id)?.id ?? t.id })));
}

export function removeTask(tasks: Task[], id: string): Task[] {
  return tasks.filter((t) => t.id !== id);
}

export function toggleTask(tasks: Task[], id: string, enabled: boolean): Task[] {
  return tasks.map((t) => (t.id === id ? { ...t, enabled } : t));
}

/** True when *task* should run at *now* and did not run yet today. */
export function isDue(task: Task, now: Date): boolean {
  if (!task.enabled || !cleanTime(task.time)) return false;
  if (task.repeat === 'weekly' && now.getDay() !== task.day) return false;
  if (task.lastRun === dateKey(now)) return false;
  const [h, m] = task.time.split(':').map(Number);
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
}

export function dueTasks(tasks: Task[], now: Date): Task[] {
  return tasks.filter((t) => isDue(t, now));
}

/** Remember that these tasks ran today, so they don't run twice. */
export function markRun(tasks: Task[], ids: string[], now: Date): Task[] {
  const key = dateKey(now);
  return tasks.map((t) => (ids.includes(t.id) ? { ...t, lastRun: key } : t));
}
