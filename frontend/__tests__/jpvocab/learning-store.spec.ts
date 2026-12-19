import { describe, expect, it } from "vitest";
import { LEARNING_CONFIG } from "../../src/ts/jpvocab/learning/config";
import {
  createFamiliarityStore,
  parseStore,
  type FamiliarityStore,
  type StoreDeps,
} from "../../src/ts/jpvocab/learning/store";
import type { LearningEventKind } from "../../src/ts/jpvocab/learning/types";

type MemoryStorage = {
  writes: number;
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
};

function memoryStorage(initial?: string): MemoryStorage {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(LEARNING_CONFIG.storageKey, initial);
  const storage: MemoryStorage = {
    writes: 0,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      storage.writes++;
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
  return storage;
}

type Setup = {
  store: FamiliarityStore;
  storage: MemoryStorage;
  timers: Map<number, { fn: () => void; ms: number }>;
  ev: (kind: LearningEventKind, key?: string) => void;
};

function setup(initial?: string): Setup {
  const storage = memoryStorage(initial);
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let nextHandle = 1;
  const deps: StoreDeps = {
    storage: () => storage,
    setInterval: (fn, ms) => {
      const handle = nextHandle++;
      timers.set(handle, { fn, ms });
      return handle;
    },
    clearInterval: (handle) => {
      timers.delete(handle as number);
    },
  };
  const store = createFamiliarityStore(deps);
  let wordIndex = 0;
  const ev = (kind: LearningEventKind, key = "駅"): void => {
    store.recordEvent({ kind, key, wordIndex: wordIndex++ });
  };
  return { store, storage, timers, ev };
}

describe("jpvocab familiarity store", () => {
  it("unseen words score the default", () => {
    expect(setup().store.getScore("駅")).toBe(50);
  });

  it("applies the configured deltas", () => {
    const { store, ev } = setup();
    ev("hint");
    expect(store.getScore("駅")).toBe(65);
    ev("slow");
    expect(store.getScore("駅")).toBe(70);
    ev("clean");
    expect(store.getScore("駅")).toBe(62);
  });

  it("slow + clean nets -3", () => {
    const { store, ev } = setup();
    ev("slow");
    ev("clean");
    store.flush();
    expect(store.getScore("駅")).toBe(47);
  });

  it("clamps at both ends after every delta", () => {
    const { store, ev } = setup();
    for (let i = 0; i < 10; i++) ev("hint");
    expect(store.getScore("駅")).toBe(100);
    ev("clean");
    expect(store.getScore("駅")).toBe(92);
    for (let i = 0; i < 20; i++) ev("clean", "本");
    expect(store.getScore("本")).toBe(10);
    ev("slow", "本");
    expect(store.getScore("本")).toBe(15);
    store.flush();
    expect(store.getScore("駅")).toBe(92);
    expect(store.getScore("本")).toBe(15);
  });

  it("getScore includes pending deltas, flush writes once", () => {
    const { store, storage, ev } = setup();
    ev("hint");
    ev("hint", "本");
    expect(store.getScore("本")).toBe(65);
    expect(storage.writes).toBe(0);
    store.flush();
    expect(storage.writes).toBe(1);
    store.flush(); // nothing pending: no write
    expect(storage.writes).toBe(1);
  });

  it("round-trips through storage", () => {
    const a = setup();
    a.ev("hint");
    a.ev("clean", "本");
    a.store.flush();
    const raw = a.storage.getItem(LEARNING_CONFIG.storageKey) as string;
    expect(JSON.parse(raw)).toEqual({
      version: 1,
      scores: { 駅: 65, 本: 42 },
    });
    const b = setup(raw);
    expect(b.store.getScore("駅")).toBe(65);
    expect(b.store.getScore("本")).toBe(42);
  });

  it("tolerates corrupt or foreign storage", () => {
    for (const raw of [
      "{nope",
      "null",
      "[]",
      '{"version":2,"scores":{"駅":90}}',
      '{"version":1,"scores":[1]}',
    ]) {
      expect(setup(raw).store.getScore("駅")).toBe(50);
    }
    expect(
      parseStore('{"version":1,"scores":{"a":"x","b":500,"c":12}}'),
    ).toEqual({ b: 100, c: 12 });
    const { store, ev } = setup("{nope");
    ev("hint");
    store.flush();
    expect(store.getScore("駅")).toBe(65);
  });

  it("timer: idempotent start, stop clears and flushes", () => {
    const { store, storage, timers, ev } = setup();
    store.startFlushTimer();
    store.startFlushTimer();
    expect(timers.size).toBe(1);
    const timer = [...timers.values()][0];
    expect(timer?.ms).toBe(10000);
    ev("hint");
    timer?.fn();
    expect(storage.writes).toBe(1);
    ev("hint");
    store.stopFlushTimer();
    expect(timers.size).toBe(0);
    expect(storage.writes).toBe(2);
  });

  it("score changes per test, reset by a new test", () => {
    const { store, ev } = setup();
    store.startFlushTimer();
    ev("hint");
    ev("clean", "本");
    expect(store.getScoreChanges()).toEqual({
      駅: { before: 50, after: 65 },
      本: { before: 50, after: 42 },
    });
    store.stopFlushTimer();
    expect(store.getScoreChanges()["駅"]).toEqual({ before: 50, after: 65 });
    store.startFlushTimer();
    expect(store.getScoreChanges()).toEqual({});
    ev("clean");
    expect(store.getScoreChanges()).toEqual({ 駅: { before: 65, after: 57 } });
  });

  it("resetFamiliarity forgets everything", () => {
    const { store, storage, ev } = setup();
    ev("hint");
    store.flush();
    ev("hint");
    store.resetFamiliarity();
    expect(store.getScore("駅")).toBe(50);
    expect(storage.getItem(LEARNING_CONFIG.storageKey)).toBeNull();
  });
});
