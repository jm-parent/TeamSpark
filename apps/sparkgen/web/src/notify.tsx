import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { Toast, type ToastProps } from '@sparks/ui/Toast';

export type NotifyTone = Extract<NonNullable<ToastProps['tone']>, 'info' | 'warning' | 'error'>;
export type Notify = (tone: NotifyTone, message: string) => void;

type Notice = { id: number; tone: NotifyTone; message: string };

const NotifyContext = createContext<Notify>(() => {});

// Un seul toast visible à la fois : un nouveau message remplace le précédent.
export function NotifyProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);

  const notify = useCallback<Notify>((tone, message) => {
    setNotice((current) => ({ id: (current?.id ?? 0) + 1, tone, message }));
  }, []);

  return (
    <NotifyContext.Provider value={notify}>
      {children}
      <div className="toast-host">
        {notice && (
          <Toast
            key={notice.id}
            open
            tone={notice.tone}
            onOpenChange={(open) => {
              if (!open) setNotice(null);
            }}
          >
            {notice.message}
          </Toast>
        )}
      </div>
    </NotifyContext.Provider>
  );
}

export function useNotify(): Notify {
  return useContext(NotifyContext);
}
