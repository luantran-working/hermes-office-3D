import { buildVietnameseVoiceLine, type VoiceLanguage } from './voiceLines.vi';

export type { VoiceLanguage };
export { buildVietnameseVoiceLine };

export type VoiceScenario =
  | 'completed'
  | 'error'
  | 'started'
  | 'thinking'
  | 'tool_use'
  | 'delegation'
  | 'gateway_online'
  | 'gateway_offline'
  | 'cron'
  | 'kanban_added'
  | 'kanban_done'
  | 'coffee'
  | 'restroom'
  | 'pet_cat'
  | 'pet_dog'
  | 'core'
  | 'sample';

export interface VoiceContext {
  agent?: string;
  task?: string;
  tool?: string;
}

const lastUsedIndex = new Map<string, number>();

function cleanSpeechToken(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/^#+/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\d{8}\s+\d{6}\s+[a-f0-9]+\b/gi, '')
    // Keep Unicode letters so Vietnamese diacritics survive (\w alone strips them)
    .replace(/[^\p{L}\p{N}\s.,'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 2) return fallback;
  return cleaned.slice(0, 46);
}

function pickVariant(language: VoiceLanguage, scenario: VoiceScenario, options: string[]): string {
  if (options.length === 0) return '';
  if (options.length === 1) return options[0];
  const key = `${language}:${scenario}`;
  const prev = lastUsedIndex.get(key) ?? -1;
  let idx = Math.floor(Math.random() * options.length);
  if (idx === prev) {
    idx = (idx + 1 + Math.floor(Math.random() * (options.length - 1))) % options.length;
  }
  lastUsedIndex.set(key, idx);
  return options[idx];
}

/**
 * Generates diverse, natural English voice announcements for every agent,
 * telemetry, and 3D lab lifecycle event.
 */
export function buildEnglishVoiceLine(
  scenario: VoiceScenario,
  ctx: VoiceContext = {}
): string {
  const agent = cleanSpeechToken(ctx.agent, 'Agent');
  const task = cleanSpeechToken(ctx.task, 'the current task');
  const tool = cleanSpeechToken(ctx.tool, 'a system tool');

  switch (scenario) {
    case 'completed':
      return pickVariant('en', scenario, [
        `${agent} here. Task ${task} has been completed.`,
        `All done on ${task}. ${agent} signing off for now.`,
        `Mission accomplished: ${task} wrapped up cleanly.`,
        `${agent} reporting completion for ${task}. Ready for the next assignment.`,
        `That is a wrap on ${task}. Everything looks solid.`,
        `Task ${task} finished cleanly with no open blockers.`,
      ]);

    case 'error':
      return pickVariant('en', scenario, [
        `Heads up: ${agent} ran into an error on ${task}.`,
        `Alert from ${agent}. Something failed during ${task}.`,
        `Warning on ${task}. ${agent} detected an execution issue.`,
        `Attention please: ${agent} hit a snag while working on ${task}.`,
        `Error alert triggered by ${agent} on ${task}. Check the logs tab.`,
      ]);

    case 'started':
      return pickVariant('en', scenario, [
        `${agent} clocking in. Starting work on ${task}.`,
        `Spinning up ${task}. ${agent} is on it.`,
        `${agent} is online and kicking off ${task}.`,
        `Picking up ${task} now. Stand by for updates.`,
        `New workflow active: ${agent} is tackling ${task}.`,
      ]);

    case 'thinking':
      return pickVariant('en', scenario, [
        `${agent} is analyzing the next steps for ${task}.`,
        `Running deep reasoning on ${task}.`,
        `${agent} is mapping out a plan for ${task}.`,
        `Weighing options carefully for ${task}.`,
      ]);

    case 'tool_use':
      return pickVariant('en', scenario, [
        `${agent} is executing ${tool} for ${task}.`,
        `Running ${tool} now to move ${task} forward.`,
        `${agent} invoked ${tool} on ${task}.`,
        `Calling ${tool} inside workspace ${task}.`,
        `Using ${tool} tool to inspect ${task}.`,
      ]);

    case 'delegation':
      return pickVariant('en', scenario, [
        `Sub-agent ${agent} deployed for ${task}.`,
        `Handing off part of ${task} to ${agent}.`,
        `Multi-agent delegation active: ${agent} picked up ${task}.`,
        `${agent} spun up as a helper agent on ${task}.`,
      ]);

    case 'gateway_online':
      return pickVariant('en', scenario, [
        `Hermes Gateway Core is online and routing telemetry.`,
        `Gateway Core connected. All agent channels standing by.`,
        `Hermes Gateway reactor synced and ready for dispatch.`,
      ]);

    case 'gateway_offline':
      return pickVariant('en', scenario, [
        `Notice: Hermes Gateway appears offline.`,
        `Gateway heartbeat paused. Telemetry is waiting to reconnect.`,
      ]);

    case 'cron':
      return pickVariant('en', scenario, [
        `Scheduled cron job ${task} just triggered.`,
        `Automated timer fired for ${task}.`,
        `Cron dispatch station started scheduled job ${task}.`,
      ]);

    case 'kanban_added':
      return pickVariant('en', scenario, [
        `New Kanban task queued: ${task}.`,
        `Added ${task} to the Kanban board.`,
        `Fresh ticket incoming on the board: ${task}.`,
      ]);

    case 'kanban_done':
      return pickVariant('en', scenario, [
        `Kanban task ${task} moved to done.`,
        `Checked off ${task} on the Kanban board.`,
        `Board update: ${task} is officially complete.`,
      ]);

    case 'coffee':
      return pickVariant('en', scenario, [
        `${agent} stepped over to the coffee bar for an espresso.`,
        `Coffee break time for ${agent}.`,
        `${agent} is recharging caffeine levels at the espresso station.`,
        `Grabbing a fresh latte before the next sprint.`,
        `${agent} is taking a quick coffee break.`,
      ]);

    case 'restroom':
      return pickVariant('en', scenario, [
        `${agent} stepped away to the restroom.`,
        `Quick washroom break for ${agent}.`,
        `${agent} popped into the washroom, right back shortly.`,
        `Pit stop at the restroom for ${agent}.`,
      ]);

    case 'pet_cat':
      return pickVariant('en', scenario, [
        `Mittens says hello from the office aisle.`,
        `Purring along nicely inside Hermes Office 3D.`,
        `The office tabby is keeping an eye on the workstations.`,
      ]);

    case 'pet_dog':
      return pickVariant('en', scenario, [
        `Buddy is patrolling the office hallway.`,
        `Woof! Good boy checking on all workstations.`,
        `Office pup reporting zero bugs in the aisle.`,
      ]);

    case 'core':
      return pickVariant('en', scenario, [
        `Hermes Gateway Core telemetry nominal.`,
        `All agent conduits synced with Gateway Core.`,
        `Quantum Gateway Core operating at full capacity.`,
      ]);

    case 'sample':
      return pickVariant('en', scenario, [
        `Task code review has been completed cleanly.`,
        `All systems green. Agent workspace is ready for dispatch.`,
        `Deployment verification finished with zero errors.`,
        `Hermes telemetry stream synchronized across all workstations.`,
      ]);
  }
}

/** Language-aware entry point used by the lab UI. */
export function buildVoiceLine(
  language: VoiceLanguage,
  scenario: VoiceScenario,
  ctx: VoiceContext = {}
): string {
  return language === 'vi'
    ? buildVietnameseVoiceLine(scenario, ctx)
    : buildEnglishVoiceLine(scenario, ctx);
}
