import type { EntityId } from '@tyron/shared/types';

/** Data-oriented entity registry. Rendering objects are intentionally excluded. */
export class EcsWorld {
  private nextEntityId = 1;
  private readonly alive = new Set<EntityId>();
  private readonly stores = new Map<string, Map<EntityId, unknown>>();

  public createEntity(): EntityId {
    const entity = this.nextEntityId++;
    this.alive.add(entity);
    return entity;
  }

  public destroyEntity(entity: EntityId): void {
    if (!this.alive.delete(entity)) return;
    for (const store of this.stores.values()) store.delete(entity);
  }

  public add<T>(entity: EntityId, component: string, data: T): T {
    this.assertAlive(entity);
    let store = this.stores.get(component);
    if (!store) {
      store = new Map<EntityId, unknown>();
      this.stores.set(component, store);
    }
    store.set(entity, data);
    return data;
  }

  public get<T>(entity: EntityId, component: string): T | undefined {
    return this.stores.get(component)?.get(entity) as T | undefined;
  }

  public remove(entity: EntityId, component: string): void {
    this.stores.get(component)?.delete(entity);
  }

  public query(...components: string[]): EntityId[] {
    if (components.length === 0) return [...this.alive];
    const first = this.stores.get(components[0]);
    if (!first) return [];
    return [...first.keys()].filter((entity) =>
      this.alive.has(entity) && components.every((name) => this.stores.get(name)?.has(entity)),
    );
  }

  public get count(): number {
    return this.alive.size;
  }

  private assertAlive(entity: EntityId): void {
    if (!this.alive.has(entity)) throw new Error(`Entity ${entity} is not alive.`);
  }
}
