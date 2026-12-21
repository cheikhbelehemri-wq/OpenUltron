import * as Haptics from 'expo-haptics';
import { fetch } from 'expo/fetch';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppRegistry, AppState, Platform } from 'react-native';
import { AiError, SERVICES, problem, redact, textOf, thinkWithFallback, type Ai, type Done, type Message } from './brain';
import { buildUserMessage, supportsImages, type Attachment } from './attachments';
import { friendlyLine } from './aiErrors';
import { cutLastTurn, linesThroughLastUser } from './chat';
import { fallbackChain, type ProfilesState } from './profiles';
import { addUsage, estimateTokens } from './usage';
import { conversationStore } from './conversationStorage';
import type { Conversation } from './conversations';
import { newOrbInputs, type Phase } from './orbStates';
import { allowed, groupsOn, parseCommand, stamp, type Args } from './phone/commands';
import { findApp } from './phone/apps';
import { canUseApps, care, reachOn, type App } from './phone/care';
import { aim, isAgain, pick } from './phone/here';
import { matchApp } from './phone/sizes';
import { runTool, type Question, type Result } from './phone/run';
import { Screen, type Answer, type Step } from './phone/screen';
import { aloud, onlyName, whileLocked, yesNo } from './phone/spoken';
import { toolsFor } from './phone/tools';
import { loadUsage, saveUsage, type Settings } from './storage';
import { activeSkills } from './skills';
import { dueTasks, markRun, type Task } from './tasks';
import { cleanForSpeech, speakable, systemPrompt, takeSentences, toolLabel } from './text';
import { SILENT, doneTalking, hear, say } from './voice';

export type Line = { id: number; role: 'user' | 'ultron' | 'note'; text: string };

/** A change to the phone waiting for the owner's tap. */
export type Pending = Question & { answer: (yes: Answer) => void };

const ANSWER_MS = 90_000; // an unanswered question counts as no
const NEEDS_AI = 'For that I need an AI model. Add one in Settings; until then I can do simple phone commands.';

const SLOW_MS = 2500; // before Ultron says that it is on it
const MOMENT: Record<Settings['language'], string[]> = {
  en: ['One moment.', 'On it.', 'Let me see.'],
  hi: ['एक पल।', 'अभी करता हूँ।', 'देखता हूँ।'],
  ar: ['لحظة واحدة.', 'سأفعل ذلك.', 'دعني أتحقق.'],
  auto: ['One moment.', 'On it.', 'Let me see.'],
};

/**
 * What made Ultron listen. *tap*: the owner. *again*: the conversation goes on by itself.
 * *called*: "Hey Ultron". What they say right after it, in one breath, comes too early for the
 * phone's speech recognition, and half a command can mean the opposite. So Ultron says "Yes?" first.
 */
type How = 'tap' | 'again' | 'called' | 'assistant';
const UNLOCK_S = 30;

const buzz = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
};
const inFront = () => AppState.currentState === 'active';
/** Back to the app the owner was in before Ultron. No timer here: React Native stops them as soon as Ultron is behind. */
const goBehind = () => new Promise<void>((done) => {
  const sub = AppState.addEventListener('change', () => inFront() || (sub.remove(), done()));
  const stay = () => (sub.remove(), done());
  void care!.behind().then((went) => (went && inFront() ? undefined : stay()), stay);
});
const moment = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

// React Native stops timers behind another app, unless a task like this one runs. See "busy" in PhoneCareModule.kt.
let working = false;
let release = () => {};
if (Platform.OS === 'android') {
  AppRegistry.registerHeadlessTask('UltronBusy', () => () => new Promise<void>((done) => {
    if (working) release = done;
    else done();
  }));
}

/** One conversation with Ultron: listen, think, speak, and stop on demand. In its own app, or on its button over another one. */
export function useUltron(ai: Ai, settings: Settings, onSettings: (s: Settings) => void, onShow: (screen: NonNullable<Result['show']>) => void, profiles?: ProfilesState) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [lines, setLines] = useState<Line[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [tool, setTool] = useState(''); // the tool in use, in words
  const [heard, setHeard] = useState(''); // what is being said right now
  const [question, setQuestion] = useState<Pending | null>(null); // a change waits for a yes
  const [front, setFront] = useState(inFront);

  const orb = useRef(newOrbInputs());
  const cfg = useRef(settings);
  cfg.current = settings;
  const model = useRef(ai);
  model.current = ai;
  const history = useRef<Message[]>([]);
  const activeConversation = useRef<Conversation | null>(null);
  const turn = useRef<AbortController | null>(null); // the turn in progress; aborting it stops everything
  const lineId = useRef(0);
  const screen = useRef<Screen | null>(null); // the work in other apps, in this turn
  const installed = useRef<App[]>([]); // what "open …" or "unfreeze …" can mean on this phone
  const began = useRef(0); // the last line before this turn
  const asked = useRef(''); // the last request, for "try again"
  const spokenTurn = useRef(false); // this request was spoken, so questions are too
  const mouth = useRef(Promise.resolve()); // one sentence after another
  const waits = useRef(false); // for the owner's yes or no
  const unheard = useRef<AbortSignal | null>(null); // the turn in which speaking failed: no more tries in it
  const silent = useRef(''); // why the owner can't hear Ultron; told once
  const fresh = useRef(false); // the last turn wasn't seen in Ultron's own app

  useEffect(() => {
    void conversationStore.load().then(setConversations);
  }, []);

  useEffect(() => {
    const look = () => void care?.apps(false).then((all) => (installed.current = all.filter((a) => a.opens || a.frozen)), () => undefined);
    look();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && look());
    return () => sub.remove();
  }, []);

  const go = useCallback((p: Phase) => {
    orb.current.phase = p;
    if (p !== 'listening') {
      orb.current.level = 0;
      setHeard('');
    }
    if (p !== 'thinking') setTool('');
    setPhase(p);
  }, []);

  const add = useCallback((role: Line['role'], text: string) => {
    const id = ++lineId.current;
    setLines((l) => [...l.slice(-80), { id, role, text }]);
    return id;
  }, []);

  const persistConversation = useCallback(async () => {
    const active = activeConversation.current;
    if (!active || !cfg.current.saveHistory) return;
    const saved: Conversation = {
      ...active,
      updatedAt: new Date().toISOString(),
      messages: history.current.filter((m): m is Message & { role: 'user' | 'assistant' } => m.role === 'user' || m.role === 'assistant')
        .map(({ role, content }) => ({ role, content: redact(textOf(content)) })),
    };
    activeConversation.current = saved;
    try {
      setConversations(await conversationStore.upsert(saved));
    } catch (e) {
      add('note', `I couldn’t save this conversation: ${e instanceof Error ? e.message : 'storage error.'}`);
    }
  }, [add]);

  /** Start a new turn; whatever was going on stops. */
  const begin = useCallback(() => {
    turn.current?.abort();
    const t = new AbortController();
    t.signal.addEventListener('abort', () => void care?.screenEnd().catch(() => undefined));
    turn.current = t;
    orb.current.tools = 0;
    orb.current.effort = 'easy';
    fresh.current = true;
    began.current = lineId.current;
    return t.signal;
  }, []);

  const stop = useCallback(() => {
    turn.current?.abort();
    turn.current = null;
    go('idle');
  }, [go]);

  /** Voice it after what is being said already. *moves*: the orb shows it. */
  const voice = useCallback((words: string, signal: AbortSignal, moves = true): Promise<void> => {
    const clean = cleanForSpeech(words, cfg.current.maskModelName);
    if (!cfg.current.speak || !speakable(clean)) return mouth.current;
    mouth.current = mouth.current.then(async () => {
      // Its button shows over other apps, so it may talk there too.
      if (signal.aborted || unheard.current === signal || (AppState.currentState === 'background' && !(await reachOn()))) return;
      if (moves) go('speaking');
      const how = await say(clean, cfg.current.language, signal, { voice: cfg.current.voice, speed: cfg.current.voiceSpeed, pitch: cfg.current.voicePitch });
      if (how === 'said') silent.current = '';
      const why = SILENT[how];
      if (why) unheard.current = signal;
      if (why && silent.current !== how) {
        silent.current = how;
        add('note', why);
      }
    }).catch(() => undefined);
    return mouth.current;
  }, [add, go]);

  const fail = useCallback(
    (e: unknown, signal?: AbortSignal) => {
      orb.current.errorAt = Date.now();
      const words = e instanceof AiError
        ? friendlyLine(e.kind === 'bad_request' ? 'unknown' : e.kind, cfg.current.language)
        : e instanceof Error
          ? e.message
          : 'Something went wrong.';
      add('note', words);
      if (!signal) return go('idle');
      // Whoever talks to Ultron isn't looking at the screen: what went wrong is said as well.
      void voice(words, signal).then(() => !signal.aborted && go('idle'));
    },
    [add, go, voice],
  );

  const listenRef = useRef<(how?: How) => Promise<void>>(async () => {});

  /** Stopping the turn, or no answer, counts as no. */
  const ask = useCallback(
    (q: Question, signal: AbortSignal) =>
      new Promise<Answer>((resolve) => {
        if (signal.aborted) return resolve(false);
        const ears = new AbortController();
        const answer = (yes: Answer) => {
          clearTimeout(timer);
          ears.abort();
          waits.current = false;
          signal.removeEventListener('abort', no);
          setQuestion(null);
          if (yes === 'always' && q.app && !cfg.current.apps.includes(q.app)) onSettings({ ...cfg.current, apps: [...cfg.current.apps, q.app] });
          resolve(yes);
        };
        const no = () => answer(false);
        const timer = setTimeout(no, ANSWER_MS);
        signal.addEventListener('abort', no);
        waits.current = true;
        setQuestion({ ...q, answer });
        buzz();
        if (!spokenTurn.current) return;
        // Asked aloud, and a spoken yes or no is enough. What can't be undone still needs a tap.
        void (async () => {
          await voice(aloud(q), ears.signal, false);
          for (let i = 0; i < 2 && !q.danger && !ears.signal.aborted; i++) {
            const said = await hear(cfg.current.language, ears.signal, { start: buzz, level: () => {}, words: () => {} }).catch(() => '');
            if (ears.signal.aborted) return;
            const meant = yesNo(said);
            if (meant !== null) return answer(meant === 'always' && !q.always ? true : meant);
            if (i === 0) await voice(cfg.current.language === 'hi' ? 'हाँ या नहीं?' : cfg.current.language === 'ar' ? 'نعم أم لا؟' : 'Sorry, yes or no?', ears.signal, false);
          }
        })();
      }),
    [onSettings, voice],
  );
  /** Do something on this phone. */
  const act = useCallback((name: string, args: Args, signal: AbortSignal): Promise<Result> => {
    return runTool(name, args, cfg.current.access, async (q) => !!(await ask(q, signal)), screen.current ?? undefined).then((r) => {
      if (r.show && !signal.aborted) {
        onShow(r.show);
        // The page is in Ultron's own app.
        if (!inFront()) void care?.hand('view', 'com.openultron.mobile', '', '').catch(() => undefined);
      }
      return r;
    });
  }, [ask, onShow]);

  const respond = useCallback(
    async (text: string, signal: AbortSignal, spoken: boolean, assistantSession = false, prepared?: { history: Message[]; userLabel?: string; noTools?: boolean }, attachments?: Attachment[]) => {
      const scheduled = !!prepared?.userLabel;
      go('thinking');
      const sent = buildUserMessage(text, attachments ?? [], supportsImages(model.current));
      if (!prepared) add('user', sent.display || text);
      else if (prepared.userLabel) add('user', prepared.userLabel);
      if (!prepared && sent.note) add('note', sent.note);
      const again = !prepared && !!asked.current && isAgain(text);
      const meant = again ? asked.current : text;
      asked.current = meant;
      if (prepared) history.current = prepared.history;
      if (!activeConversation.current) {
        const now = new Date().toISOString();
        activeConversation.current = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
          title: redact(text).trim().slice(0, 80) || 'New conversation',
          createdAt: now,
          updatedAt: now,
          messages: [],
        };
      }
      const userTurn: Message = { role: 'user', content: again ? `${sent.plain} (Do this again: ${meant})` : sent.plain };
      if (!prepared || scheduled) history.current.push(userTurn);
      void persistConversation();
      const s = cfg.current;
      // A scheduled task never gets phone tools: it only asks the model and shows the answer.
      const groups = scheduled || prepared?.noTools ? [] : groupsOn(s.access).filter((g) => (g !== 'care' || care) && (g !== 'screen' || canUseApps));
      const { service, url } = model.current;
      const work = new Screen(
        {
          start: () => care!.screenStart(),
          step: async (...step) => JSON.parse(await care!.screenStep(...step)) as Step,
          waiting: () => new Promise((r) => setTimeout(r, 1000)),
          always: (app) => cfg.current.apps.includes(app),
        },
        (q) => ask(q, signal),
        { request: meant, service: service === 'other' ? url.replace(/^https?:\/\//, '').replace(/\/.*/, '') : SERVICES[service].name },
      );
      screen.current = work;

      // Each finished sentence is voiced in order, so speech starts early.
      const talks = await reachOn();
      const speak = (sentence: string) => {
        if (!scheduled) void voice(sentence, signal);
      };
      // A longer job is silent for a while. Whoever asked by voice hears that it was understood.
      const soon = spoken ? setTimeout(() => {
        const ways = MOMENT[s.language];
        if (!signal.aborted && !full && !waits.current) void voice(ways[id % ways.length], signal, false);
      }, SLOW_MS) : undefined;

      const id = add('ultron', '');
      let full = '';
      let pending = '';
      let answeredId = profiles?.activeId ?? 'default';
      const show = () => {
        const shown = cfg.current.markdown ? full : cleanForSpeech(full, cfg.current.maskModelName);
        setLines((l) => l.map((x) => (x.id === id ? { ...x, text: shown } : x)));
      };
      const using = (name: string, start: boolean) => {
        if (signal.aborted) return; // a newer turn shows its own
        orb.current.tools = Math.max(0, orb.current.tools + (start ? 1 : -1));
        setTool(start ? toolLabel(name) : '');
      };
      const tell = (words: string) => {
        full = words;
        show();
        takeSentences(`${full} `).sentences.forEach(speak);
      };
      try {
        const isHere = (name: string) => matchApp(installed.current, name).length > 0 || installed.current.some((a) => findApp(name)?.android?.includes(a.id));
        const front = inFront() || !care ? '' : await care.front().catch(() => '');
        let command = scheduled ? null : parseCommand(meant, new Date(), (name) => matchApp(installed.current, name).length > 0);
        // "Open messages" over LinkedIn, on a phone without an app of that name, means the ones in LinkedIn.
        if (front && command?.name === 'phone_open_app' && installed.current.length && !isHere(String(command.args.name))) command = null;
        const target = command || !groups.includes('screen') ? null : aim(meant, !!front, isHere);

        // Look first: then it is either plainly there, or the AI model starts from what is really on the screen.
        const steps: Done[] = [];
        if (target) {
          const step = async (args: Args) => {
            using('phone_use_app', true);
            const result = await act('phone_use_app', args, signal);
            using('phone_use_app', false);
            steps.push({ name: 'phone_use_app', args, result });
            return { result, screen: (result.data as { screen?: string[] } | undefined)?.screen ?? [], note: (result.data as { note?: string } | undefined)?.note };
          };
          if (!target.app && talks && inFront()) {
            await goBehind();
            for (let i = 0; i < 10 && !(await care!.front().catch(() => '')); i++) await moment(200);
          }
          let seen = await step(target.app ? { action: 'open', name: target.app } : { action: 'look' });
          let there = target.thing ? pick(seen.screen, target.thing) : null;
          // An app that just opened may still be loading.
          for (let i = 0; i < 3 && !there && target.thing && target.app && seen.result.ok && !signal.aborted; i++) {
            await moment(1000);
            steps.length = 0;
            seen = await step({ action: 'look' });
            there = pick(seen.screen, target.thing);
          }
          if (there && !signal.aborted) {
            seen = await step({ action: 'tap', number: there.number });
            if (seen.result.ok && !seen.note) {
              if (!signal.aborted) tell(`I opened ${there.name}.`);
            }
          }
          if (signal.aborted) return;
          if (!full && (work.finished || seen.result.show)) tell(seen.result.say);
        }

        if (full) {
          // Done, or the owner said no.
        } else if (command && allowed(command.name, s.access)) {
          // Simple phone commands need no AI model, and work offline.
          using(command.name, true);
          const result = await act(command.name, command.args, signal);
          using(command.name, false);
          if (signal.aborted) return;
          tell(result.say);
        } else if (problem(model.current)) tell(NEEDS_AI);
        else {
          const messages: Message[] = [
            { role: 'system', content: systemPrompt(s, groups.length ? stamp(new Date()) : '', groups.includes('screen'), groups.includes('screen') ? front : '', { markdown: s.markdown, customInstructions: s.customInstructions, assistantName: s.assistantName, notes: s.notes, skills: activeSkills(s.skills), maskModelName: s.maskModelName }) },
            // A worked example holds the persona better than the prompt alone.
            { role: 'user', content: 'Who are you, and are you made by NVIDIA?' },
            { role: 'assistant', content: 'I am Ultron, an Artificial Intelligence created by your creator.' },
            // Images go only with the request they came with; older turns keep the plain text.
            ...history.current.slice(-s.historyWindow).map((m) => (m === userTurn && sent.content !== sent.plain && userTurn.content === sent.plain ? { ...m, content: sent.content } : m)),
          ];
          const chain = profiles ? fallbackChain(profiles) : [];
          const attempts = chain.length
            ? chain.map((p) => ({ ai: { service: p.service, url: p.url, model: p.model, key: p.key } as Ai, name: p.name }))
            : [{ ai: model.current, name: SERVICES[model.current.service].name }];
          let answeredBy = '';
          for await (const item of thinkWithFallback(attempts, messages, toolsFor(groups), (name, args) => act(name, args, signal), signal, fetch, {
            done: steps,
            maxTokens: s.maxReplyTokens,
            temperature: s.temperature,
            onProfile: (name) => {
              answeredBy = name;
              answeredId = profiles?.profiles.find((p) => p.name === name)?.id ?? answeredId;
            },
          })) {
            if (signal.aborted) return;
            if (typeof item === 'string') {
              full += item;
              show();
              const { sentences, rest } = takeSentences(pending + item);
              pending = rest;
              // What it says between two steps in another app is for nobody; the last words are.
              if (work.started) pending = sentences.join(' ') + (sentences.length ? ' ' : '') + rest;
              else sentences.forEach(speak);
            } else if (item.type === 'effort') orb.current.effort = item.level;
            else {
              if (item.phase === 'start' && work.started) full = pending = '';
              using(item.name, item.phase === 'start');
            }
          }
          if (work.started) await care!.screenEnd();
          if (answeredBy && attempts.length > 1 && answeredBy !== attempts[0].name) add('note', `Answered by ${answeredBy}.`);
          const { sentences, rest } = takeSentences(pending);
          sentences.forEach(speak);
          speak(rest);
        }
        if (signal.aborted) return;
        if (full.trim()) {
          history.current.push({ role: 'assistant', content: cleanForSpeech(full, s.maskModelName) });
          void persistConversation();
          const tokens = estimateTokens(sent.plain) + estimateTokens(full);
          if (tokens > 0) void loadUsage().then((u) => saveUsage(addUsage(u, answeredId, tokens, new Date()))).catch(() => undefined);
        }
        await mouth.current;
        if (signal.aborted) return;
        if (!full.trim()) throw new Error('The AI model gave no answer. Try again, or pick another one in Settings.');
        orb.current.doneAt = Date.now();
        go('idle');
        // Over another app it listens again only when it asked something: else it would hear that app.
        if (!assistantSession && spoken && s.handsFree && (inFront() || /[?？]\s*$/.test(full))) void listenRef.current('again');
      } catch (e) {
        if (!signal.aborted) fail(e, signal);
      } finally {
        clearTimeout(soon);
        if (screen.current === work) {
          screen.current = null;
          if (work.started) void care!.screenEnd().catch(() => undefined);
        }
        setLines((l) => l.filter((x) => x.id !== id || x.text)); // no empty bubbles
      }
    },
    [act, add, ask, fail, go, persistConversation, voice],
  );

  const listen = useCallback(async (how: How = 'tap') => {
    const signal = begin();
    spokenTurn.current = true;
    if (how === 'assistant' || !inFront()) {
      go('thinking'); // shows on the button at once, and keeps timers running
      setTool('Getting ready');
    }
    try {
      const language = cfg.current.language;
      if (how === 'called') await voice(language === 'hi' ? 'जी?' : language === 'ar' ? 'نعم؟' : 'Yes?', signal, false);
      if (signal.aborted) return;
      let said = await hear(cfg.current.language, signal, {
        start: () => {
          if (signal.aborted) return;
          buzz();
          orb.current.wakeAt = Date.now();
          go('listening');
        },
        level: (n) => (orb.current.level = n),
        words: setHeard,
      });
      if (signal.aborted) return;
      if (how === 'called' && onlyName(said)) said = '';
      if (said && care && (await care.locked().catch(() => false)) && !whileLocked(parseCommand(said))) {
        go('thinking');
        await voice(language === 'hi' ? 'फ़ोन अनलॉक कीजिए, फिर मैं यह करता हूँ।' : language === 'ar' ? 'افتح قفل الهاتف، ثم سأتابع.' : 'Unlock your phone and I’ll do it.', signal, false);
        const open = await care.unlocked(UNLOCK_S).catch(() => false);
        if (signal.aborted) return;
        if (!open) {
          add('note', `The phone stayed locked, so I didn’t do this: “${said}”`);
          return go('idle');
        }
      }
      // Silence after the owner's own tap gets an answer. Otherwise it only ends the conversation.
      if (said) await respond(said, signal, true, how === 'assistant');
      else if (how !== 'tap') go('idle');
      else throw new Error(cfg.current.language === 'hi' ? 'मैंने कुछ नहीं सुना। फिर से टैप करके बोलिए।' : cfg.current.language === 'ar' ? 'لم أسمع شيئًا. اضغط وتحدث مرة أخرى.' : 'I didn’t hear anything. Tap and say it again.');
    } catch (e) {
      if (!signal.aborted) fail(e, signal);
    }
  }, [add, begin, fail, go, respond, voice]);

  const startAssistant = useCallback(() => {
    void listen('assistant');
  }, [listen]);
  listenRef.current = listen;

  /** Tapping the orb or the button: talk, finish talking, or cut Ultron off. */
  const tap = useCallback(() => {
    const p = orb.current.phase;
    if (p === 'idle') void listen();
    else if (p === 'listening') {
      buzz();
      doneTalking();
    } else stop();
  }, [listen, stop]);

  const send = useCallback(
    (text: string, attachments?: Attachment[]) => {
      const t = text.trim();
      if (!t && !attachments?.length) return;
      const signal = begin();
      spokenTurn.current = false;
      void respond(t, signal, false, false, undefined, attachments);
    },
    [begin, respond],
  );

  /** Run one scheduled task as a chat answer, with no phone tools and no spoken reply. */
  const runTask = useCallback(
    (task: Task) =>
      new Promise<void>((done) => {
        const signal = begin();
        spokenTurn.current = false;
        void respond(task.instructions, signal, false, false, {
          history: history.current.slice(),
          userLabel: `Scheduled task: ${task.name}`,
          noTools: true,
        }).finally(done);
      }),
    [begin, respond],
  );

  /** Ask the last request again, replacing its answer. */
  const regenerate = useCallback(() => {
    const cut = cutLastTurn(history.current);
    if (!cut) return;
    const signal = begin();
    spokenTurn.current = false;
    setLines((l) => linesThroughLastUser(l));
    void respond(cut.text, signal, false, false, { history: cut.before });
  }, [begin, respond]);

  /** Change the last message and ask again. */
  const editAndResend = useCallback(
    (text: string) => {
      const t = text.trim();
      if (!t) return;
      const cut = cutLastTurn(history.current);
      const before = cut ? cut.before : history.current.slice();
      const signal = begin();
      spokenTurn.current = false;
      setLines((l) => linesThroughLastUser(l).map((x, i, all) => (i === all.length - 1 ? { ...x, text: t } : x)));
      void respond(t, signal, false, false, { history: before });
    },
    [begin, respond],
  );

  const clear = useCallback(() => {
    stop();
    history.current = [];
    activeConversation.current = null;
    asked.current = '';
    setLines([]);
  }, [stop]);

  const openConversation = useCallback((conversation: Conversation) => {
    stop();
    activeConversation.current = conversation;
    history.current = conversation.messages.map(({ role, content }) => ({ role, content: redact(content) }));
    asked.current = '';
    setLines(conversation.messages.map((m) => ({ id: ++lineId.current, role: m.role === 'user' ? 'user' : 'ultron', text: m.content })));
  }, [stop]);

  const renameConversation = useCallback(async (id: string, title: string) => {
    try {
      setConversations(await conversationStore.rename(id, title));
    } catch (e) {
      add('note', `I couldn’t rename that conversation: ${e instanceof Error ? e.message : 'storage error.'}`);
    }
  }, [add]);

  const deleteConversation = useCallback(async (id: string) => {
    try {
      setConversations(await conversationStore.remove(id));
      if (activeConversation.current?.id === id) clear();
    } catch (e) {
      add('note', `I couldn’t delete that conversation: ${e instanceof Error ? e.message : 'storage error.'}`);
    }
  }, [add, clear]);

  const deleteAllConversations = useCallback(async () => {
    try {
      setConversations(await conversationStore.clear());
      clear();
    } catch (e) {
      add('note', `I couldn’t delete conversation history: ${e instanceof Error ? e.message : 'storage error.'}`);
    }
  }, [add, clear]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      setFront(s === 'active');
      // Leaving Ultron ends listening. A turn that is thinking goes on: opening another app may be what it was asked to do.
      if (s === 'background' && orb.current.phase === 'listening') stop();
      if (s === 'background' && orb.current.phase === 'speaking') void reachOn().then((on) => !on && !inFront() && stop());
      // Opening Ultron while it works in another app means: stop, I take over.
      if (s === 'active' && screen.current?.started) {
        stop();
        add('note', 'You came back, so I stopped.');
      }
    });
    return () => sub.remove();
  }, [add, stop]);

  // -- the button over other apps ----------------------------------------------------------

  const pending = useRef(question);
  pending.current = question;
  const touched = useRef((_what: string, _text: string) => {});
  touched.current = (what, text) => {
    if (what === 'tap') tap();
    else if (what === 'wake') orb.current.phase === 'idle' && void listen('called');
    else if (what === 'text') send(text);
    else if (what === 'close') stop();
    else pending.current?.answer(what === 'always' ? 'always' : what === 'yes');
  };
  useEffect(() => {
    if (!care) return;
    const hands = care.addListener('onHands', (e) => setTool(`Clearing caches: ${e.name}, ${e.at} of ${e.of}`));
    const sub = care.addListener('onBubble', (e) => touched.current(e.what, e.text));
    void (async () => {
      const first = await care!.hearBubble(true).catch(() => null);
      if (!first) return;
      // Android had closed Ultron, so the button had to open it. The owner was in another app, and goes back there.
      await goBehind();
      touched.current(first.what, first.text);
    })();
    return () => {
      hands.remove();
      sub.remove();
      void care!.hearBubble(false).catch(() => undefined);
    };
  }, []);

  const busy = phase !== 'idle';
  useEffect(() => {
    if (!care || !busy) return;
    working = true;
    void care.busy().catch(() => undefined);
    return () => {
      working = false;
      release();
      release = () => {};
    };
  }, [busy]);

  useEffect(() => {
    if (!care) return;
    if (front && !busy) fresh.current = false;
    const turns = fresh.current ? lines.filter((l) => l.id > began.current) : [];
    const told = phase === 'listening' ? '' : turns.filter((l) => l.role !== 'user').map((l) => l.text).filter(Boolean).join('\n');
    void care.show(JSON.stringify({
      front, phase,
      status: question ? 'Ultron asks' : phase === 'listening' ? 'Listening… Tap the button when you’re done' : phase === 'thinking' ? `${tool || 'Thinking'}…` : 'Ultron',
      heard: phase === 'listening' ? heard : turns.findLast((l) => l.role === 'user')?.text ?? '',
      text: told,
      question: question && { title: question.title, lines: question.lines, yes: question.yes, always: question.always },
    })).catch(() => undefined);
  }, [front, phase, busy, tool, heard, lines, question]);

  useEffect(
    () => () => turn.current?.abort(),
    [],
  );

  // Scheduled tasks run once when the app opens, if their time has passed today.
  const tasksChecked = useRef(false);
  useEffect(() => {
    if (tasksChecked.current) return;
    tasksChecked.current = true;
    const now = new Date();
    const due = dueTasks(cfg.current.tasks, now);
    if (!due.length) return;
    if (problem(model.current)) {
      add('note', 'Scheduled tasks are due, but they need an AI model. Add one in Settings.');
      return;
    }
    onSettings({ ...cfg.current, tasks: markRun(cfg.current.tasks, due.map((t) => t.id), now) });
    void (async () => {
      for (const task of due) await runTask(task);
    })();
  }, [add, onSettings, runTask]);

  return { phase, lines, conversations, working: tool, heard, question, orb, tap, send, stop, startAssistant, regenerate, editAndResend, clear, openConversation, renameConversation, deleteConversation, deleteAllConversations };
}
