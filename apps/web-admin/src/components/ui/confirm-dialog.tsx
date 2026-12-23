"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertTriangle, CheckCircle2, HelpCircle } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning" | "default";
};

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/** Centralized promise-based confirmation dialog provider. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolveRef = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((opts) => {
    return new Promise<boolean>((resolve) => {
      resolveRef.current?.(false);
      resolveRef.current = resolve;
      setOptions(opts);
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setOptions(null);
  }, []);

  const tone = options?.tone ?? "default";
  const Icon = tone === "danger" || tone === "warning" ? AlertTriangle : HelpCircle;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={Boolean(options)}
        onClose={() => settle(false)}
        title={options?.title}
        description={options?.message}
        icon={Icon}
        tone={tone === "danger" ? "rose" : tone === "warning" ? "amber" : "blue"}
        size="sm"
        labelledBy="confirm-dialog-title"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => settle(false)}
            >
              {options?.cancelLabel ?? "Cancel"}
            </Button>
            <Button
              type="button"
              variant={tone === "danger" ? "destructive" : "default"}
              size="sm"
              autoFocus
              onClick={() => settle(true)}
            >
              {tone === "default" ? (
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              ) : null}
              {options?.confirmLabel ?? "Confirm"}
            </Button>
          </>
        }
      >
        {options?.message ? (
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">
            {options.message}
          </p>
        ) : null}
      </Modal>
    </ConfirmContext.Provider>
  );
}

/** Hook exposing an async confirm() that resolves true/false. */
export function useConfirm(): ConfirmFn {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error("useConfirm must be used inside ConfirmProvider");
  }
  return ctx;
}
