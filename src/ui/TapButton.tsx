import { type ButtonHTMLAttributes, useRef } from 'react';

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick' | 'type'> & { onTap: () => void };

/**
 * Botão que responde ao PRIMEIRO toque no iPhone.
 *
 * Quando a página ainda está desacelerando depois de uma rolagem, o iOS usa o toque só
 * para parar a rolagem e descarta o "click" — o botão acende, mas nada acontece.
 * Aqui o toque é tratado no touchend (se o dedo não se moveu), e o click sintético é
 * cancelado com preventDefault, para não cair no que aparecer no lugar do botão
 * (ex.: o "Excluir" da confirmação). Mouse e teclado continuam usando o click normal.
 */
export function TapButton({ onTap, disabled, ...rest }: Props) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  return (
    <button
      type="button"
      disabled={disabled}
      {...rest}
      onTouchStart={(e) => {
        const p = e.touches[0];
        start.current = { x: p.clientX, y: p.clientY, t: Date.now() };
      }}
      onTouchMove={(e) => {
        const s = start.current;
        const p = e.touches[0];
        if (s && Math.hypot(p.clientX - s.x, p.clientY - s.y) > 10) start.current = null; // virou rolagem
      }}
      onTouchCancel={() => {
        start.current = null;
      }}
      onTouchEnd={(e) => {
        const s = start.current;
        start.current = null;
        if (!s || disabled || Date.now() - s.t > 700) return;
        e.preventDefault();
        onTap();
      }}
      onClick={() => {
        if (!disabled) onTap();
      }}
    />
  );
}
