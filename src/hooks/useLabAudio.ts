import { useEffect } from 'react';
import type { LabSettings } from '../utils/settingsStorage';
import {
  computeChannelVolume,
  playDataTransmission,
  playTypingBurst,
  unlockAudioContext,
  updateAmbientHum,
} from '../utils/soundEffects';

interface LabAudioOptions {
  settings: LabSettings;
  effectiveTheme: 'light' | 'dark';
  activeCount: number;
  isFlowing: boolean;
  hasActiveFlow: boolean;
}

/**
 * Per-channel volumes plus the ambient/typing/data-flow sound loops. Audio is
 * unlocked on the first user gesture (browser autoplay policy).
 */
export function useLabAudio({ settings, effectiveTheme, activeCount, isFlowing, hasActiveFlow }: LabAudioOptions) {
  const typingVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.typingSoundEnabled,
    settings.typingVolume
  );
  const dataFlowVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.dataFlowSoundEnabled,
    settings.dataFlowVolume
  );
  const alertVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.alertSoundEnabled,
    settings.alertVolume
  );
  const voiceVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.voiceEnabled,
    settings.voiceVolume
  );
  const ambientVol = computeChannelVolume(
    settings.soundEnabled,
    settings.masterVolume,
    settings.ambientSoundEnabled,
    settings.ambientVolume
  );

  useEffect(() => {
    const unlock = () => unlockAudioContext();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    updateAmbientHum(
      settings.soundEnabled && settings.ambientSoundEnabled,
      ambientVol,
      effectiveTheme,
      settings.weatherEffect
    );
  }, [
    settings.soundEnabled,
    settings.ambientSoundEnabled,
    ambientVol,
    effectiveTheme,
    settings.weatherEffect,
  ]);

  useEffect(() => {
    if (typingVol <= 0.005 || activeCount === 0) return;
    const intervalMs = Math.max(190, 420 - activeCount * 35);
    const id = window.setInterval(() => {
      if (Math.random() < 0.72) {
        playTypingBurst(typingVol, 1 + Math.floor(Math.random() * 2));
      }
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [typingVol, activeCount]);

  useEffect(() => {
    if (dataFlowVol <= 0.005 || !hasActiveFlow) return;
    const id = window.setInterval(() => {
      if (Math.random() < 0.75) {
        playDataTransmission(dataFlowVol);
      }
    }, 1850);
    return () => window.clearInterval(id);
  }, [dataFlowVol, hasActiveFlow]);

  return { typingVol, dataFlowVol, alertVol, voiceVol, ambientVol, isFlowing };
}
