import { contextBridge, ipcRenderer } from 'electron';

export interface GfsDesktopApi {
  platform: NodeJS.Platform;
  isElectron: true;
  pickFolder: () => Promise<string | null>;
}

const api: GfsDesktopApi = {
  platform: process.platform,
  isElectron: true,
  pickFolder: () => ipcRenderer.invoke('gfs:pickFolder') as Promise<string | null>,
};

contextBridge.exposeInMainWorld('gfs', api);
