import { useEffect, useState } from 'react';
import { todayKey } from './dates';

/** Data de hoje que vira sozinha à meia-noite (e ao voltar para o app). */
export function useToday() {
  const [today, setToday] = useState(todayKey);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
      t = setTimeout(() => {
        setToday(todayKey());
        schedule();
      }, next.getTime() - now.getTime());
    };
    schedule();
    const onVis = () => {
      if (document.visibilityState === 'visible') setToday(todayKey());
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return today;
}
