/** A fixed set of reusable objects, so gameplay does not allocate while running. */
export class ObjectPool<T> {
  private readonly active: T[] = [];
  private readonly free: T[] = [];

  constructor(capacity: number, create: () => T) {
    for (let i = 0; i < capacity; i++) this.free.push(create());
  }

  get activeItems(): readonly T[] {
    return this.active;
  }

  /** Returns undefined when every object is in use. */
  acquire(): T | undefined {
    const item = this.free.pop();
    if (item !== undefined) this.active.push(item);
    return item;
  }

  /** Updates every active object, and takes back those for which `keep` returns false. */
  update(keep: (item: T) => boolean): void {
    // Backwards, because a released object is replaced by the last one.
    for (let i = this.active.length - 1; i >= 0; i--) {
      const item = this.active[i]!;
      if (keep(item)) continue;
      this.active[i] = this.active[this.active.length - 1]!;
      this.active.pop();
      this.free.push(item);
    }
  }
}
