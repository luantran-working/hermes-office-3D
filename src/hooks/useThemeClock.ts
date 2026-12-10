import { useEffect, useState } from 'react';
import type { LabSettings } from '../utils/settingsStorage';

/**
 * Effective light/dark theme: either the manual setting or a clock-driven
 * schedule (light between 06:00 and 18:00, dark otherwise).
 */
export function useThemeClock(settings: LabSettings): 'light' | 'dark' {
  const [clockHour, setClockHour] = useState(() => new Date().getHours());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockHour(new Date().getHours());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return settings.themeSchedule === 'auto_clock'
    ? clockHour >= 6 && clockHour < 18
      ? 'light'
      : 'dark'
    : settings.theme;
}
