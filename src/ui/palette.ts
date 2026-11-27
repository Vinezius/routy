/**
 * Cores de categorias/hábitos. Tons médios escolhidos para manter contraste ≥ 3:1
 * tanto no tema claro quanto no escuro (ícones e gráficos).
 */
export const COLORS: { id: string; label: string; hex: string }[] = [
  { id: 'red', label: 'Vermelho', hex: '#D9443F' },
  { id: 'coral', label: 'Coral', hex: '#E0645A' },
  { id: 'orange', label: 'Laranja', hex: '#C97321' },
  { id: 'amber', label: 'Âmbar', hex: '#A8841A' },
  { id: 'lime', label: 'Lima', hex: '#7A9A1E' },
  { id: 'green', label: 'Verde', hex: '#3C9A4E' },
  { id: 'teal', label: 'Verde-água', hex: '#22977F' },
  { id: 'cyan', label: 'Ciano', hex: '#1F9AAE' },
  { id: 'blue', label: 'Azul', hex: '#2F86D6' },
  { id: 'indigo', label: 'Índigo', hex: '#5B5FE0' },
  { id: 'purple', label: 'Roxo', hex: '#8B62D9' },
  { id: 'pink', label: 'Rosa', hex: '#D2559A' },
  { id: 'brown', label: 'Marrom', hex: '#9A7B5F' },
  { id: 'slate', label: 'Grafite', hex: '#6B7785' },
];

const byId = new Map(COLORS.map((c) => [c.id, c.hex]));

export function colorHex(id: string | undefined): string {
  return (id && byId.get(id)) || '#6B7785';
}
