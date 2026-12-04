import type { GameSettings, PlayerSnapshot } from '@tyron/shared/types';

const DATABASE_NAME = 'tyron-engine';
const DATABASE_VERSION = 1;

export class SaveRepository {
  private database?: IDBDatabase;

  public async initialise(): Promise<void> {
    if (this.database) return;
    this.database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('saves')) database.createObjectStore('saves');
        if (!database.objectStoreNames.contains('settings')) database.createObjectStore('settings');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  public async readSave(slot = 'slot-1'): Promise<PlayerSnapshot | undefined> {
    return this.read<PlayerSnapshot>('saves', slot);
  }

  public async writeSave(snapshot: PlayerSnapshot, slot = 'slot-1'): Promise<void> {
    await this.write('saves', slot, snapshot);
  }

  public async readSettings(): Promise<GameSettings | undefined> {
    return this.read<GameSettings>('settings', 'primary');
  }

  public async writeSettings(settings: GameSettings): Promise<void> {
    await this.write('settings', 'primary', settings);
  }

  private async read<T>(store: string, key: string): Promise<T | undefined> {
    await this.initialise();
    return new Promise<T | undefined>((resolve, reject) => {
      const request = this.database!.transaction(store, 'readonly').objectStore(store).get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error);
    });
  }

  private async write<T>(store: string, key: string, value: T): Promise<void> {
    await this.initialise();
    await new Promise<void>((resolve, reject) => {
      const transaction = this.database!.transaction(store, 'readwrite');
      transaction.objectStore(store).put(value, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  }
}
