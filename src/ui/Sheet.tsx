import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef } from 'react';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  /** "sheet" sobe de baixo (celular) / centraliza (desktop); "drawer" abre pela esquerda */
  variant?: 'sheet' | 'drawer';
  hideHeader?: boolean;
  /** nome acessível quando não há título visível (ex.: menu lateral) */
  label?: string;
}

/**
 * Folha inferior acessível baseada em <dialog> nativo:
 * foco preso dentro, Esc fecha, fundo inerte, foco volta ao botão que abriu.
 */
export function Sheet({ open, ...rest }: SheetProps) {
  if (!open) return null;
  return <SheetInner {...rest} />;
}

function SheetInner({ onClose, title, children, variant = 'sheet', hideHeader, label }: Omit<SheetProps, 'open'>) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const prev = document.activeElement as HTMLElement | null;
    if (!d.open) d.showModal();
    // Foco no próprio diálogo: leitores de tela anunciam o título e nenhum item
    // aparece "selecionado" sem a pessoa ter escolhido. Tab continua navegando normalmente.
    d.focus({ preventScroll: true });
    const onCancel = (e: Event) => {
      e.preventDefault();
      closeRef.current();
    };
    d.addEventListener('cancel', onCancel);
    return () => {
      d.removeEventListener('cancel', onCancel);
      if (d.open) d.close();
      if (prev && document.contains(prev)) prev.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={variant}
      tabIndex={-1}
      aria-label={title ? undefined : label}
      aria-labelledby={title ? titleId : undefined}
      onClick={(e) => {
        if (e.target === ref.current) closeRef.current();
      }}
    >
      {variant === 'sheet' ? (
        <>
          <div className="sheet-handle" aria-hidden="true" />
          {!hideHeader && (
            <div className="sheet-head">
              <h2 id={titleId}>{title}</h2>
              <button type="button" className="icon-btn" aria-label="Fechar" onClick={() => closeRef.current()}>
                <X size={22} />
              </button>
            </div>
          )}
          <div className="sheet-body">{children}</div>
        </>
      ) : (
        children
      )}
    </dialog>
  );
}
