import { create } from 'zustand';

interface ToastState {
  message?: string;
  show(message: string): void;
}

let timer: ReturnType<typeof setTimeout> | undefined;

export const useToast = create<ToastState>()((set) => ({
  show: (message) => {
    clearTimeout(timer);
    set({ message });
    timer = setTimeout(() => set({ message: undefined }), 2500);
  },
}));
