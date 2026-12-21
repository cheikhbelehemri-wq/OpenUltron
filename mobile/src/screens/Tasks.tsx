import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { C } from '../theme';
import { MAX_TASKS, TASK_INSTRUCTIONS_CHARS, TASK_NAME_CHARS, WEEKDAYS, addTask, cleanTime, removeTask, toggleTask, updateTask, type Repeat, type Task } from '../tasks';
import { Button } from '../ui';

/** Scheduled tasks: they run when the app opens, with no phone actions. */
export function TasksEditor({ tasks, onChange }: { tasks: Task[]; onChange: (t: Task[]) => void }) {
  const [name, setName] = useState('');
  const [how, setHow] = useState('');
  const [time, setTime] = useState('09:00');
  const [repeat, setRepeat] = useState<Repeat>('daily');
  const [day, setDay] = useState(1);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const full = tasks.length >= MAX_TASKS && editing === null;
  const reset = () => {
    setName('');
    setHow('');
    setTime('09:00');
    setRepeat('daily');
    setDay(1);
    setEditing(null);
    setNote('');
  };
  const save = () => {
    const clean = cleanTime(time);
    if (!clean) return setNote('Use a time like 09:00 (24-hour).');
    if (!how.trim()) return setNote('Write what Ultron should do.');
    const draft = { name, instructions: how, time: clean, repeat, day };
    if (editing) onChange(updateTask(tasks, editing, draft));
    else if (tasks.length >= MAX_TASKS) return setNote(`You can have up to ${MAX_TASKS} scheduled tasks.`);
    else onChange(addTask(tasks, draft));
    reset();
  };
  const edit = (t: Task) => {
    setEditing(t.id);
    setName(t.name);
    setHow(t.instructions);
    setTime(t.time);
    setRepeat(t.repeat);
    setDay(t.day);
    setNote('');
  };
  return (
    <View style={s.group}>
      <Text style={s.title} accessibilityRole="header">
        Scheduled tasks
      </Text>
      <Text style={s.help}>
        Short jobs that run when you open Ultron, at their time, once a day or on one weekday. They only ask your AI model and show the answer in the chat, marked “Scheduled task”. They never act on your phone. Nothing runs while the app is closed. Secret-like text is hidden before saving.
      </Text>
      {tasks.map((t) => (
        <View key={t.id} style={[s.row, { marginTop: 10, alignItems: 'flex-start' }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{t.name}</Text>
            <Text style={s.help}>
              {t.repeat === 'weekly' ? `Every ${WEEKDAYS.find(([n]) => n === t.day)?.[1] ?? 'Monday'}` : 'Every day'} at {t.time}
              {t.lastRun ? ` · last run ${t.lastRun}` : ''}
            </Text>
            <Text style={s.help}>{t.instructions}</Text>
          </View>
          <Switch
            value={t.enabled}
            onValueChange={(enabled) => onChange(toggleTask(tasks, t.id, enabled))}
            accessibilityLabel={`Use the task ${t.name}`}
            trackColor={{ true: C.accent, false: C.line }}
            thumbColor={C.text}
          />
          <Pressable accessibilityRole="button" accessibilityLabel={`Edit the task ${t.name}`} onPress={() => edit(t)} style={s.link}>
            <Text style={s.linkText}>Edit</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete the task ${t.name}`}
            onPress={() => {
              onChange(removeTask(tasks, t.id));
              if (editing === t.id) reset();
            }}
            style={s.link}
          >
            <Text style={s.linkText}>Delete</Text>
          </Pressable>
        </View>
      ))}
      {editing ? <Text style={[s.help, { marginTop: 8 }]}>Editing “{tasks.find((t) => t.id === editing)?.name ?? ''}”. Change the fields, then tap Save task.</Text> : null}
      {tasks.length >= MAX_TASKS && !editing ? <Text style={[s.help, { marginTop: 8 }]}>You reached {MAX_TASKS} scheduled tasks. Delete one to add another.</Text> : null}
      <TextInput
        style={[s.input, { marginTop: 10 }]}
        value={name}
        onChangeText={setName}
        maxLength={TASK_NAME_CHARS}
        placeholder="Task name, for example: Morning news"
        placeholderTextColor={C.muted}
        accessibilityLabel="Task name"
      />
      <TextInput
        style={[s.input, { minHeight: 84, paddingTop: 12, textAlignVertical: 'top' }, /[\u0600-\u06ff]/u.test(how) && { writingDirection: 'rtl', textAlign: 'right' }]}
        value={how}
        onChangeText={setHow}
        maxLength={TASK_INSTRUCTIONS_CHARS}
        multiline
        placeholder="What should Ultron do? For example: list three good news stories from today"
        placeholderTextColor={C.muted}
        accessibilityLabel="Task instructions"
      />
      <Text style={s.label}>Time (24-hour)</Text>
      <TextInput
        style={s.input}
        value={time}
        onChangeText={(v) => {
          setTime(v);
          setNote('');
        }}
        maxLength={5}
        placeholder="09:00"
        placeholderTextColor={C.muted}
        accessibilityLabel="Task time, 24-hour"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Text style={s.label}>Repeat</Text>
      <View style={s.rowButtons} accessibilityRole="radiogroup" accessibilityLabel="Repeat">
        {(['daily', 'weekly'] as Repeat[]).map((r) => (
          <View key={r} style={{ flex: 1 }}>
            <Button title={r === 'daily' ? 'Every day' : 'Every week'} quiet={repeat !== r} onPress={() => setRepeat(r)} />
          </View>
        ))}
      </View>
      {repeat === 'weekly' && (
        <>
          <Text style={s.label}>Day</Text>
          <View style={s.days} accessibilityRole="radiogroup" accessibilityLabel="Weekday">
            {WEEKDAYS.map(([n, label]) => (
              <Pressable
                key={n}
                onPress={() => setDay(n)}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityState={{ checked: day === n }}
                style={[s.day, day === n && s.dayOn]}
              >
                <Text style={[s.dayText, day === n && { color: C.onAccent }]}>{label.slice(0, 3)}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      <View style={{ gap: 8, marginTop: 10 }}>
        <Button title={editing ? 'Save task' : 'Add task'} quiet disabled={full} onPress={save} />
        {editing ? <Button title="Cancel editing" quiet onPress={reset} /> : null}
      </View>
      {note ? <Text style={s.note} accessibilityLiveRegion="polite">{note}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  group: { paddingVertical: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowButtons: { flexDirection: 'row', gap: 8 },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  day: { minWidth: 44, minHeight: 44, paddingHorizontal: 8, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' },
  dayOn: { backgroundColor: C.accent, borderColor: C.accent },
  dayText: { color: C.text, fontSize: 13, fontWeight: '600' },
  title: { color: C.text, fontSize: 18, fontWeight: '700', marginBottom: 6 },
  label: { color: C.text, fontSize: 15, fontWeight: '600', marginBottom: 6, marginTop: 6 },
  help: { color: C.muted, fontSize: 14, lineHeight: 20 },
  note: { color: C.text, fontSize: 15, lineHeight: 22, marginTop: 10 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: C.text, fontSize: 14, fontWeight: '600', textDecorationLine: 'underline' },
  input: { height: 50, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.panel, color: C.text, fontSize: 16, paddingHorizontal: 14, marginBottom: 6 },
});
