// Deletes handed-over content that Morph never took. Without the `alarms` permission only a timer in the worker can do it
// on time, so it is armed whenever the worker finds content that still waits, whoever stored it (the popup does too).
import type { Stored } from "./payload.ts";
import type { PayloadStore } from "./store.ts";

/** What the popup sends the worker when it opens and after it stored content. It holds nothing else. */
export const CLEAN_UP_MESSAGE = "clean-up";

/** Sweeps now, and again just after the next piece of content expires. A sleeping worker does it when it wakes. */
export function createCleanUp(
  store: Pick<PayloadStore, "sweep">,
  onExpired: (stored: Stored, id: string) => void,
): () => Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return async function cleanUp(): Promise<void> {
    const { next } = await store.sweep(onExpired);
    clearTimeout(timer);
    timer =
      next === undefined
        ? undefined
        : setTimeout(() => {
            void cleanUp().catch(() => undefined);
          }, next + 1000);
  };
}
