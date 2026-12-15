import {
  CampaignSaveError, asCampaignSaveError, decodeCampaignSave, emptyCampaignSave,
  type CampaignSave,
} from '../application/CampaignProgress';

export type CampaignCommit = {
  readonly status: 'committed' | 'stale' | 'superseded';
  readonly save: CampaignSave;
};

/** A commit compares revisions and records its operation ID in the same transaction as the save. */
export interface CampaignStore {
  read(): Promise<CampaignSave>;
  commit(expectedRevision: number, operationId: string, next: CampaignSave): Promise<CampaignCommit>;
}

const DEFAULT_DATABASE_NAME = 'bauble-bandit-campaign';
const DATABASE_VERSION = 1;
const STORE = 'campaign';
const SAVE_KEY = 'current';

type Listen = <T>(request: IDBRequest<T>, receive: (result: T) => void) => void;

/** Origin- and browser-profile-local campaign storage. Each call closes its own connection. */
export class IndexedDbCampaignStore implements CampaignStore {
  constructor(private readonly databaseName = DEFAULT_DATABASE_NAME, private readonly timeoutMs?: number) {}

  read(): Promise<CampaignSave> {
    return this.transact('readwrite', (store, listen, finish) => {
      listen(store.openCursor(SAVE_KEY), cursor => {
        const save = cursor ? decodeCampaignSave(cursor.value) : emptyCampaignSave();
        // Upgrade the envelope and its milestone awards together. Board and operation revisions stay intact.
        if (cursor && cursor.value.version !== save.version) cursor.update(save);
        finish(save);
      });
    });
  }

  async commit(expectedRevision: number, operationId: string, next: CampaignSave): Promise<CampaignCommit> {
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0 ||
        next.revision !== expectedRevision + 1 || !operationId) {
      throw new CampaignSaveError('corrupt', 'The proposed campaign write has an invalid revision or operation ID.');
    }
    const proposed = decodeCampaignSave(structuredClone(next));

    return this.transact('readwrite', (store, listen, finish) => {
      listen(store.openCursor(SAVE_KEY), cursor => {
        const current = cursor ? decodeCampaignSave(cursor.value) : emptyCampaignSave();
        if (current.revision === expectedRevision) {
          store.add(operationId, proposed.revision);
          store.put(proposed, SAVE_KEY);
          finish({ status: 'committed', save: proposed });
        } else if (current.revision < expectedRevision) {
          finish({ status: 'stale', save: current });
        } else {
          // A retry can prove its original commit even if another client has since moved on.
          listen(store.openCursor(proposed.revision), receipt => {
            if (!receipt || typeof receipt.value !== 'string' || !receipt.value) {
              throw new CampaignSaveError('corrupt', 'The campaign write receipt is missing or malformed.');
            }
            const status = receipt.value !== operationId ? 'stale'
              : current.revision === proposed.revision ? 'committed' : 'superseded';
            finish({ status, save: current });
          });
        }
      });
    });
  }

  private open(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = globalThis.indexedDB.open(this.databaseName, DATABASE_VERSION);
      let blocked = false;
      const timeout = this.timeoutMs === undefined ? undefined : setTimeout(() => {
        blocked = true;
        reject(new CampaignSaveError('unavailable', 'Campaign storage did not open. Try again.'));
      }, this.timeoutMs);
      request.onupgradeneeded = () => {
        if (blocked) {
          request.transaction?.abort();
          return;
        }
        request.result.createObjectStore(STORE);
      };
      request.onblocked = () => {
        clearTimeout(timeout);
        blocked = true;
        reject(new CampaignSaveError('unavailable', 'Another connection is blocking campaign storage.'));
      };
      request.onerror = () => {
        clearTimeout(timeout);
        const error = request.error;
        reject(error?.name === 'VersionError'
          ? new CampaignSaveError('unsupported', 'This campaign database uses an unsupported version.', { cause: error })
          : error);
      };
      request.onsuccess = () => {
        clearTimeout(timeout);
        const database = request.result;
        if (blocked) {
          database.close();
          return;
        }
        database.onversionchange = () => database.close();
        resolve(database);
      };
    });
  }

  protected async transact<T>(
    mode: 'readonly' | 'readwrite',
    run: (store: IDBObjectStore, listen: Listen, finish: (value: T) => void) => void,
  ): Promise<T> {
    let database: IDBDatabase | undefined;
    try {
      database = await this.open();
      if (!database.objectStoreNames.contains(STORE)) {
        throw new CampaignSaveError('corrupt', 'The campaign database is missing its save store.');
      }
      const transaction = database.transaction(STORE, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined);
      return await new Promise<T>((resolve, reject) => {
        let result: T;
        let failure: unknown;
        const timeout = this.timeoutMs === undefined ? undefined : setTimeout(() => {
          failure = new CampaignSaveError('unavailable', 'Campaign storage did not finish. Try again.');
          try { transaction.abort(); } catch { /* A completed operation can be verified by its receipt. */ }
          reject(failure);
        }, this.timeoutMs);
        const finish = (value: T) => { result = value; };
        const attempt = (action: () => void) => {
          try {
            action();
          } catch (error) {
            failure = error;
            transaction.abort();
          }
        };
        // Queue follow-up requests inside IDB callbacks while the transaction is active.
        const listen: Listen = (request, receive) => {
          request.onsuccess = () => attempt(() => receive(request.result));
        };
        transaction.oncomplete = () => { clearTimeout(timeout); resolve(result); };
        transaction.onabort = () => { clearTimeout(timeout); reject(failure ?? transaction.error); };
        attempt(() => run(transaction.objectStore(STORE), listen, finish));
      });
    } catch (error) {
      throw asCampaignSaveError(error);
    } finally {
      database?.close();
    }
  }
}
