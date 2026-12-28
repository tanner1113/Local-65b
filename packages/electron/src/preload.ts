import { contextBridge } from 'electron';

export interface GfsDesktopApi {
  platform: NodeJS.Platform;
  isElectron: true;
}

const api: GfsDesktopApi = {
  platform: process.platform,
  isElectron: true,
};

contextBridge.exposeInMainWorld('gfs', api);
