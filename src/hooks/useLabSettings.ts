import { useEffect, useState } from 'react';
import { LabSettings, loadLabSettings, saveLabSettings } from '../utils/settingsStorage';

/**
 * Settings state with localStorage persistence (load once on mount, save on
 * every change). The storage layer already clamps/migrates legacy values.
 */
export function useLabSettings() {
  const [settings, setSettings] = useState<LabSettings>(() => loadLabSettings());

  useEffect(() => {
    saveLabSettings(settings);
  }, [settings]);

  return { settings, setSettings };
}
