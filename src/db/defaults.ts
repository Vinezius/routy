import type { Category } from './types';

/** Mesmas categorias padrão do HabitNow, para a migração parecer familiar. */
const DEFAULTS: [id: string, name: string, icon: string, color: string][] = [
  ['quit', 'Parar mau hábito', 'ban', 'red'],
  ['art', 'Arte', 'palette', 'pink'],
  ['meditation', 'Meditação', 'flower', 'purple'],
  ['study', 'Estudo', 'study', 'indigo'],
  ['sports', 'Esportes', 'bike', 'blue'],
  ['entertainment', 'Entretenimento', 'movie', 'cyan'],
  ['social', 'Social', 'chat', 'teal'],
  ['finance', 'Finanças', 'wallet', 'green'],
  ['health', 'Saúde', 'pulse', 'coral'],
  ['work', 'Trabalho', 'work', 'slate'],
  ['nutrition', 'Nutrição', 'salad', 'lime'],
  ['home', 'Casa', 'house', 'orange'],
  ['outdoor', 'Ar livre', 'mountain', 'amber'],
  ['other', 'Outros', 'shapes', 'brown'],
];

export function defaultCategories(now = Date.now()): Category[] {
  return DEFAULTS.map(([id, name, icon, color], order) => ({
    id: `cat-${id}`,
    name,
    icon,
    color,
    order,
    createdAt: now,
    updatedAt: now,
    dirty: 1,
  }));
}
