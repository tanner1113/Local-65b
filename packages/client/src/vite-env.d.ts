/// <reference types="vite/client" />

export interface GfsDesktopApi {
  platform: string;
  isElectron: true;
  pickFolder: () => Promise<string | null>;
}

declare global {
  interface Window {
    gfs?: GfsDesktopApi;
  }
}

export {};
