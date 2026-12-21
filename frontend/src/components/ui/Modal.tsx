"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";

/** Nativ <dialog> asosidagi modal: fokus tuzog'i, Esc bilan yopish. */
export function Modal({ open, onClose, title, description, children, footer, wide = false }: {
  open: boolean; onClose: () => void; title: string; description?: React.ReactNode; children: React.ReactNode;
  footer?: React.ReactNode; wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose(); }}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? "max-w-3xl" : "max-w-lg"} rounded-2xl border border-line bg-surface p-0 text-ink shadow-[var(--shadow-pop)] backdrop:bg-ink/30 backdrop:backdrop-blur-[2px]`}
      aria-labelledby="modal-title">
      {open && (
        <div className="fade-in">
          <div className="flex items-start justify-between gap-4 px-6 pt-5">
            <div>
              <h2 id="modal-title" className="text-[17px] font-semibold">{title}</h2>
              {description && <p className="mt-1 text-[13.5px] text-muted">{description}</p>}
            </div>
            <button type="button" onClick={onClose} aria-label="Yopish"
              className="rounded-lg p-1.5 text-muted hover:bg-subtle hover:text-ink cursor-pointer">
              <X className="size-4" />
            </button>
          </div>
          <div className="px-6 py-5 max-h-[70vh] overflow-y-auto">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-4 bg-subtle/50 rounded-b-2xl">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
