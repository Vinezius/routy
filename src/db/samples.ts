import { newItem, saveItem } from './repo';
import { addDays, todayKey } from '../lib/dates';
import { uid } from '../lib/store';

/** Exemplos para quem quer ver o Routy funcionando logo de cara. */
export async function createSamples() {
  const today = todayKey();
  const samples = [
    newItem('habit', {
      name: 'Beber água',
      icon: 'glass',
      color: 'cyan',
      categoryId: 'cat-health',
      evaluation: 'numeric',
      goal: { op: 'atLeast', target: 8, unit: 'copos' },
      reminders: [{ id: uid(), time: '10:00', mode: 'notification' }],
      priority: 2,
    }),
    newItem('habit', {
      name: 'Ler',
      icon: 'book',
      color: 'indigo',
      categoryId: 'cat-study',
      evaluation: 'timer',
      goal: { op: 'atLeast', target: 20 },
      time: '21:00',
    }),
    newItem('habit', {
      name: 'Exercício físico',
      icon: 'dumbbell',
      color: 'blue',
      categoryId: 'cat-sports',
      frequency: { type: 'perPeriod', times: 3, period: 'week' },
    }),
    newItem('habit', {
      name: 'Meditar',
      icon: 'flower',
      color: 'purple',
      categoryId: 'cat-meditation',
      frequency: { type: 'daily' },
    }),
    newItem('habit', {
      name: 'Rotina da manhã',
      icon: 'sunrise',
      color: 'orange',
      evaluation: 'checklist',
      checklist: [
        { id: uid(), text: 'Arrumar a cama' },
        { id: uid(), text: 'Alongar' },
        { id: uid(), text: 'Café da manhã' },
      ],
      time: '07:00',
    }),
    newItem('task', {
      name: 'Planejar a semana',
      icon: 'journal',
      color: 'teal',
      categoryId: 'cat-work',
      frequency: { type: 'weekDays', days: [0] },
    }),
    newItem('task', {
      name: 'Pagar conta de luz',
      icon: 'wallet',
      color: 'green',
      categoryId: 'cat-finance',
      startDate: addDays(today, 1),
      priority: 3,
    }),
    newItem('event', {
      name: 'Consulta no dentista',
      icon: 'doctor',
      color: 'coral',
      categoryId: 'cat-health',
      startDate: addDays(today, 3),
      time: '15:30',
      duration: 60,
    }),
  ];
  let order = Date.now();
  for (const s of samples) await saveItem({ ...s, order: order++ });
}
