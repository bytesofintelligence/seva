// Auto-save for profile forms: changes are saved a moment after the person
// stops typing or taps something, so there's no Save button to remember.
//
//   const auto = useAutoSave({ value, validate, save });
//   auto.reset(loadedValue)   // after loading, so the form starts "saved"
//   auto.status / auto.message // for an AutoSaveStatus line
//   await auto.flush()        // save now (e.g. before leaving)
//
// Nothing is saved while `validate` returns a reason (e.g. an empty name or a
// half-typed bank number); the reason is shown instead, and saving resumes
// as soon as it's fixed. Pair with useSaveBeforeLeaving so a pending change
// is saved (or the person is asked) when they go back.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { usePreventRemove } from 'expo-router';

const DEFAULT_DELAY_MS = 900;

export type AutoSaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'invalid' | 'error';

export interface AutoSave<T> {
  status: AutoSaveStatus;
  /** Line to show the person, or null for nothing. */
  message: string | null;
  /** There are changes that haven't been saved yet. */
  dirty: boolean;
  /** Why the current changes can't be saved, if they can't. */
  invalidReason: string | null;
  /** Mark this value as what's already saved (call after loading). */
  reset: (value: T) => void;
  /** Save now if there's anything to save. Resolves false if it couldn't. */
  flush: () => Promise<boolean>;
}

export function useAutoSave<T>({
  value,
  validate,
  save,
  delay = DEFAULT_DELAY_MS,
}: {
  value: T;
  validate: (value: T) => string | null;
  save: (value: T) => Promise<void>;
  delay?: number;
}): AutoSave<T> {
  const key = JSON.stringify(value);
  // null until reset() is called: nothing is saved before the form has loaded.
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // A failed save, remembered with the value that failed: any new edit
  // makes it stale, so the next save is attempted.
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const [hasSaved, setHasSaved] = useState(false);

  // The newest value/callbacks, for timers and flush().
  const latest = useRef({ value, key, validate, save });
  useEffect(() => {
    latest.current = { value, key, validate, save };
  });

  const loaded = savedKey !== null;
  const dirty = loaded && key !== savedKey;
  const invalidReason = dirty ? validate(value) : null;
  const failure = failed && failed.key === key ? failed.message : null;

  const run = useCallback(async (): Promise<boolean> => {
    const current = latest.current;
    if (current.validate(current.value)) return false;
    setSaving(true);
    setFailed(null);
    try {
      await current.save(current.value);
      setSavedKey(current.key);
      setHasSaved(true);
      return true;
    } catch (err: any) {
      console.error('Auto-save failed:', err);
      setFailed({ key: current.key, message: err?.message || "Couldn't save your changes" });
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  // Save a moment after the last change. Waits for any save in progress, so
  // saves never overlap or land out of order. A failed save waits for the
  // next change rather than retrying in a loop.
  useEffect(() => {
    if (!dirty || invalidReason || saving || failure) return;
    const timer = setTimeout(run, delay);
    return () => clearTimeout(timer);
  }, [key, dirty, invalidReason, saving, failure, run, delay]);

  const reset = useCallback((v: T) => {
    setSavedKey(JSON.stringify(v));
    setFailed(null);
  }, []);

  const flush = useCallback(async () => {
    const current = latest.current;
    if (savedKey !== null && current.key === savedKey) return true;
    return run();
  }, [run, savedKey]);

  let status: AutoSaveStatus = 'idle';
  let message: string | null = null;
  if (saving) {
    status = 'saving';
    message = 'Saving…';
  } else if (failure) {
    status = 'error';
    message = `Couldn't save: ${failure}`;
  } else if (invalidReason) {
    status = 'invalid';
    message = `Not saved yet: ${invalidReason}`;
  } else if (dirty) {
    status = 'pending';
    message = 'Saving…';
  } else if (hasSaved) {
    status = 'saved';
    message = '✓ All changes saved';
  } else if (loaded) {
    message = 'Changes save automatically';
  }

  return { status, message, dirty, invalidReason, reset, flush };
}

/**
 * When the person leaves the screen (Back, swipe, Done), save anything
 * pending first. If something can't be saved, ask: keep editing, or leave
 * without those changes. Returns a function that lets the next navigation
 * through without asking (e.g. after signing out or deleting the account).
 */
export function useSaveBeforeLeaving(saves: AutoSave<any>[]): () => void {
  const [bypass, setBypass] = useState(false);
  const anyDirty = saves.some((s) => s.dirty);
  // Filled in below; the callback runs later, after it's set.
  const disableRef = useRef<() => void>(() => {});

  const disablePrevention = usePreventRemove(anyDirty && !bypass, ({ repeat }) => {
    const pending = saves.filter((s) => s.dirty);
    const leave = () => {
      setBypass(true);
      disableRef.current();
      repeat();
    };
    const askToDiscard = (title: string, reason: string) =>
      Alert.alert(title, reason, [
        { text: 'Keep editing', style: 'cancel' },
        { text: 'Leave without saving', style: 'destructive', onPress: leave },
      ]);

    const blocked = pending.find((s) => s.invalidReason);
    if (blocked) {
      askToDiscard('Some changes aren’t saved', `${blocked.invalidReason}.`);
      return;
    }

    Promise.all(pending.map((s) => s.flush())).then((results) => {
      if (results.every(Boolean)) leave();
      else askToDiscard("Couldn't save your changes", 'Check your connection and try again, or leave without saving.');
    });
  });

  useEffect(() => {
    disableRef.current = disablePrevention;
  }, [disablePrevention]);

  return useCallback(() => {
    setBypass(true);
    disablePrevention();
  }, [disablePrevention]);
}
