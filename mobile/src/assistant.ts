export type AssistantStage = 'idle' | 'listening' | 'working' | 'closed';
export type AssistantEvent = 'show' | 'listen' | 'work' | 'done' | 'stop' | 'dismiss';

/** The small lifecycle shared by the system-session entry point and the chat UI. */
export function assistantStep(stage: AssistantStage, event: AssistantEvent): AssistantStage {
  if (event === 'show') return 'listening';
  if (event === 'stop' || event === 'dismiss' || event === 'done') return 'closed';
  if (stage === 'closed') return stage;
  if (event === 'listen') return 'listening';
  if (event === 'work') return 'working';
  return stage;
}
