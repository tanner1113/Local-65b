import { EventEmitter } from 'node:events';
import type { OcrQueueItem, StorageMutationEvent, StorageMutationType } from '@gfs/shared';

export type StorageMutationHandler = (event: StorageMutationEvent) => void;
export type OcrQueueHandler = (item: OcrQueueItem) => void;

export class AppEvents {
  private readonly emitter = new EventEmitter();

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  emitStorageMutation(
    type: StorageMutationType,
    payload: Omit<StorageMutationEvent, 'type' | 'timestamp'>,
  ): StorageMutationEvent {
    const event: StorageMutationEvent = {
      type,
      timestamp: new Date().toISOString(),
      ...payload,
    };
    this.emitter.emit('storageMutation', event);
    this.emitter.emit(type, event);
    return event;
  }

  onStorageMutation(handler: StorageMutationHandler): () => void {
    this.emitter.on('storageMutation', handler);
    return () => this.emitter.off('storageMutation', handler);
  }

  offStorageMutation(handler: StorageMutationHandler): void {
    this.emitter.off('storageMutation', handler);
  }

  emitDocumentNeedsOcr(item: OcrQueueItem): void {
    this.emitter.emit('documentNeedsOcr', item);
  }

  onDocumentNeedsOcr(handler: OcrQueueHandler): () => void {
    this.emitter.on('documentNeedsOcr', handler);
    return () => this.emitter.off('documentNeedsOcr', handler);
  }

  queueDocumentOcr(absolutePath: string, relativePath: string): OcrQueueItem {
    const item: OcrQueueItem = {
      absolutePath,
      relativePath,
      queuedAt: new Date().toISOString(),
    };
    this.emitDocumentNeedsOcr(item);
    return item;
  }
}
