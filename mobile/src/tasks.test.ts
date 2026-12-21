import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeSettings } from './settings.ts';
import { MAX_TASKS, TASK_INSTRUCTIONS_CHARS, addTask, cleanTime, dateKey, dueTasks, isDue, markRun, normalizeTasks, removeTask, toggleTask, updateTask } from './tasks.ts';

const at = (y: number, m: number, d: number, h: number, min: number) => new Date(y, m - 1, d, h, min, 0, 0);

test('times must be a valid 24-hour clock value', () => {
  assert.equal(cleanTime('09:30'), '09:30');
  assert.equal(cleanTime(' 23:59 '), '23:59');
  assert.equal(cleanTime('24:00'), '');
  assert.equal(cleanTime('9:30'), '');
  assert.equal(cleanTime('noon'), '');
  assert.equal(cleanTime(930), '');
});

test('a daily task is due at its time, and only once a day', () => {
  const tasks = addTask([], { name: 'Morning', instructions: 'Say hi', time: '09:00', repeat: 'daily', day: 0 }, 1);
  const [task] = tasks;
  assert.equal(isDue(task, at(2026, 12, 21, 8, 59)), false);
  const dueAt = at(2026, 12, 21, 9, 0);
  assert.equal(isDue(task, dueAt), true);
  assert.deepEqual(dueTasks(tasks, dueAt).map((t) => t.id), [task.id]);
  const ran = markRun(tasks, [task.id], dueAt);
  assert.equal(ran[0].lastRun, dateKey(dueAt));
  assert.equal(isDue(ran[0], at(2026, 12, 21, 23, 0)), false);
  assert.equal(isDue(ran[0], at(2026, 12, 22, 9, 0)), true);
});

test('disabled tasks never run', () => {
  const tasks = addTask([], { name: 'Off', instructions: 'Do it', time: '09:00', repeat: 'daily', day: 0 }, 1);
  const now = at(2026, 12, 21, 10, 0);
  assert.equal(dueTasks(toggleTask(tasks, tasks[0].id, false), now).length, 0);
  assert.equal(toggleTask(tasks, tasks[0].id, false)[0].enabled, false);
});

test('a weekly task runs only on its weekday', () => {
  // 2026-12-21 is a Monday (1).
  const now = at(2026, 12, 21, 10, 0);
  assert.equal(now.getDay(), 1);
  const monday = addTask([], { name: 'Mon', instructions: 'Weekly report', time: '09:00', repeat: 'weekly', day: 1 }, 1);
  const tuesday = addTask([], { name: 'Tue', instructions: 'Weekly report', time: '09:00', repeat: 'weekly', day: 2 }, 2);
  assert.deepEqual(dueTasks(monday, now).map((t) => t.name), ['Mon']);
  assert.deepEqual(dueTasks(tuesday, now), []);
  assert.equal(isDue(tuesday[0], at(2026, 12, 22, 9, 1)), true);
});

test('saved tasks are redacted, capped and cleaned', () => {
  const s = mergeSettings({
    onboarded: true,
    tasks: [
      { name: 'Secret', instructions: 'send my password is hunter2', time: 'bad' },
      { instructions: '   ' },
      null,
      { name: 'Weekly', instructions: 'Read news', time: '07:15', repeat: 'weekly', day: 99, enabled: false },
    ],
  });
  assert.equal(s.tasks.length, 2);
  assert.ok(!s.tasks[0].instructions.includes('hunter2'));
  assert.ok(s.tasks[0].instructions.includes('[hidden]'));
  assert.equal(s.tasks[0].time, '09:00');
  assert.equal(s.tasks[0].repeat, 'daily');
  assert.equal(s.tasks[0].enabled, true);
  assert.equal(s.tasks[1].day, 6);
  assert.equal(s.tasks[1].enabled, false);
  assert.equal(s.onboarded, true);
  const long = normalizeTasks([{ name: 'n'.repeat(90), instructions: 'x'.repeat(TASK_INSTRUCTIONS_CHARS + 20), time: '08:00' }])[0];
  assert.equal(long.name.length, 60);
  assert.equal(long.instructions.length, TASK_INSTRUCTIONS_CHARS);
  assert.equal(mergeSettings({}).onboarded, false);
  assert.deepEqual(mergeSettings({ tasks: 'bad' }).tasks, []);
});

test('add, update, remove and the limit of tasks', () => {
  let list = addTask([], { name: 'A', instructions: 'step', time: '08:00', repeat: 'daily', day: 0 }, 1);
  const id = list[0].id;
  list = updateTask(list, id, { name: 'B', instructions: 'step two', time: '10:30', repeat: 'weekly', day: 3 });
  assert.equal(list[0].id, id);
  assert.equal(list[0].name, 'B');
  assert.equal(list[0].time, '10:30');
  assert.equal(list[0].repeat, 'weekly');
  assert.equal(list[0].day, 3);
  list = removeTask(list, id);
  assert.equal(list.length, 0);
  let full: ReturnType<typeof addTask> = [];
  for (let i = 0; i < MAX_TASKS + 2; i++) full = addTask(full, { name: `T${i}`, instructions: 'do it', time: '09:00', repeat: 'daily', day: 0 }, i + 1);
  assert.equal(full.length, MAX_TASKS);
  const extra = addTask(full, { name: 'Extra', instructions: 'do it', time: '09:00', repeat: 'daily', day: 0 }, 99);
  assert.equal(extra, full);
});
