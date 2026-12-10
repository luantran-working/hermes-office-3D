import { Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import {
  EnglishVoiceOption,
  getAvailableVoices,
  speakAgentAnnouncement,
} from '../utils/soundEffects';
import { buildVoiceLine, VoiceContext, VoiceScenario } from '../utils/voiceLines';
import type { LabSettings } from '../utils/settingsStorage';

export const IMPORTANT_SCENARIOS = new Set<VoiceScenario>([
  'completed',
  'error',
  'delegation',
  'cron',
  'kanban_done',
  'gateway_online',
  'gateway_offline',
  'sample',
]);

/**
 * Owns the employee voice layer: installed-voice discovery for the active UI
 * language, the per-language voiceURI guard, and the announce() helper that
 * respects the verbosity filter and chatter cooldown.
 */
export function useVoiceAnnouncer(
  settings: LabSettings,
  setSettings: Dispatch<SetStateAction<LabSettings>>,
  voiceVol: number
) {
  const [availableVoices, setAvailableVoices] = useState<EnglishVoiceOption[]>([]);
  const lastChatterAtRef = useRef(0);

  useEffect(() => {
    const syncVoices = () => {
      const list = getAvailableVoices(settings.language);
      setAvailableVoices(list);
      if (list.length > 0) {
        // A voice saved for the other language must not leak into this one
        setSettings((prev) =>
          prev.voiceURI && !list.some((v) => v.voiceURI === prev.voiceURI)
            ? { ...prev, voiceURI: '' }
            : prev
        );
      }
    };
    syncVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', syncVoices);
    }
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.removeEventListener?.('voiceschanged', syncVoices);
      }
    };
  }, [settings.language, setSettings]);

  const sayVoice = useCallback(
    (
      scenario: VoiceScenario,
      ctx: VoiceContext = {},
      seed = 0,
      options: { urgent?: boolean; chatterCooldownMs?: number } = {}
    ) => {
      if (voiceVol <= 0.01) return;
      if (settings.voiceFilter === 'important' && !IMPORTANT_SCENARIOS.has(scenario)) {
        return;
      }
      const now = performance.now();
      const cooldown = options.chatterCooldownMs ?? 0;
      if (!options.urgent && cooldown > 0 && now - lastChatterAtRef.current < cooldown) {
        return;
      }
      if (cooldown > 0) {
        lastChatterAtRef.current = now;
      }
      const line = buildVoiceLine(settings.language, scenario, ctx);
      speakAgentAnnouncement(line, voiceVol, seed, {
        urgent: options.urgent,
        minIntervalMs: options.urgent ? 0 : 2600,
        voiceURI: settings.voiceURI,
        voiceRate: settings.voiceRate,
        language: settings.language,
      });
    },
    [voiceVol, settings.voiceFilter, settings.voiceURI, settings.voiceRate, settings.language]
  );

  return { availableVoices, sayVoice };
}
