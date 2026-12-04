import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="panel px-5 py-6 text-muted">
      <strong className="block text-ink text-base mb-1">{title}</strong>
      {children}
    </div>
  );
}

export function ErrorNote({ message }: { message: string }) {
  return (
    <p role="alert" className="text-alert text-sm my-2">
      {message}
    </p>
  );
}

export function Loading() {
  return <p className="text-muted">Loading…</p>;
}

export function PanelHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-line px-4 pt-3.5 pb-2.5">
      <div>
        <h2 className="heading text-xl leading-tight">{title}</h2>
        {sub && <p className="text-muted text-[13.5px] mt-0.5">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

const ToastContext = createContext<(text: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((t: string) => {
    setText(t);
    setShown(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShown(false), 3500);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className={`fixed left-1/2 -translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom,0px)+18px)] z-30 max-w-[calc(100%-24px)] rounded-md bg-ink text-panel px-3.5 py-2 text-sm transition-opacity ${shown ? "opacity-100" : "opacity-0 pointer-events-none"}`}
      >
        {text}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
