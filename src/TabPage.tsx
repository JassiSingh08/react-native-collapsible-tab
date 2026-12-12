import React, { useEffect, useMemo, type ReactNode } from 'react';
import {
  scrollTo,
  startMapper,
  stopMapper,
  useAnimatedReaction,
  useAnimatedRef,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import type Animated from 'react-native-reanimated';
import { reanimatedDeps } from './reanimatedCompat';
import {
  TabPageContext,
  useCollapsingTabsContext,
  type TabPageContextValue,
  type TabRestoreRequest,
} from './context';

// Resolved once; Container already guards windowed against this being present,
// so by the time `windowed` is true here, Activity is guaranteed defined.
const Activity:
  | React.ComponentType<{ mode: 'visible' | 'hidden'; children: ReactNode }>
  | undefined =
  (React as unknown as { Activity?: never }).Activity ??
  (React as unknown as { unstable_Activity?: never }).unstable_Activity;

type TabPageProps = {
  index: number;
  name: string;
  restoreRequest: SharedValue<TabRestoreRequest | null>;
  /** False while a lazy tab hasn't been focused yet — renders the placeholder instead. */
  mount: boolean;
  /** Container has an active windowConfig (and <Activity> is available). */
  windowed: boolean;
  /** Whether this tab is inside the live window. Only meaningful when windowed. */
  active: boolean;
  placeholder?: ReactNode;
  children: ReactNode;
};

/**
 * Per-tab wrapper. Owns the animated ref to the tab's scroll view so the
 * header pan gesture (which writes `dragTarget`) can drive this list via
 * scrollTo entirely on the UI thread.
 */
export function TabPage({
  index,
  name,
  restoreRequest,
  mount,
  windowed,
  active,
  placeholder,
  children,
}: TabPageProps) {
  const {
    dragTarget,
    activeIndexSV,
    offsets,
    collapse,
    collapseRangeSV,
    revealHeaderOnScroll,
  } = useCollapsingTabsContext();
  const scrollRef = useAnimatedRef<Animated.ScrollView>();

  const nativeOffset = offsets[index];
  const maxScrollOffset = useSharedValue<number | null>(null);

  useAnimatedReaction(
    () => dragTarget.value,
    (target, prev) => {
      if (prev === null || target === prev) return;
      if (Math.round(activeIndexSV.value) !== index) return;
      scrollTo(scrollRef, 0, target, false);
    },
    reanimatedDeps([index]),
  );

  const previousFrame = useSharedValue<{
    active: boolean;
    offset: number;
    target: number | null;
    id: number | undefined;
  } | null>(null);

  // Register collapse as a mapper output. A reaction can write to it after
  // the header style has already run, leaving the overlay one frame behind
  // its native list. Declaring the output orders all collapse readers after us.
  useEffect(() => {
    const mapper = startMapper(
      () => {
        'worklet';
        const active = Math.round(activeIndexSV.value) === index;
        const request = restoreRequest.value;
        if (!active && !request) {
          previousFrame.value = null;
          return;
        }
        const offset = nativeOffset?.value ?? 0;
        const limit = maxScrollOffset.value;
        // A short list can clamp its saved depth, but wait until its content
        // fills the visible header range before applying any offset.
        const target =
          request && limit !== null &&
          limit + 0.5 >= Math.min(request.headerOffset, collapseRangeSV.value)
            ? Math.min(request.offset, limit)
            : null;
        const prev = previousFrame.value;
        previousFrame.value = { active, offset, target, id: request?.id };

        if (request) {
          if (target === null) return;
          if (Math.abs(offset - target) < 0.5) {
            // The native list is already here, or its scroll event confirmed it.
            restoreRequest.value = null;
          } else if (request.id !== prev?.id || target !== prev?.target) {
            // Reanimated owns the UI-runtime ref and checks it in scrollTo.
            scrollTo(scrollRef, 0, target, false);
          }
          return;
        }

        // A restore or newly selected page sets a baseline without moving the header.
        if (!active || !prev?.active || prev.id !== undefined || offset === prev.offset) return;

        // Clamp at 0 so iOS top-bounce rebounds don't read as scroll-down.
        const clampedOffset = Math.max(offset, 0);
        const delta = clampedOffset - Math.max(prev.offset, 0);
        const current = collapse.value;
        let next = current;
        if (delta > 0) {
          next = Math.min(current + delta, collapseRangeSV.value);
        } else if (delta < 0) {
          next = revealHeaderOnScroll
            ? Math.max(current + delta, 0)
            : Math.min(current, clampedOffset);
        }
        // A pinned header needs no transform updates as its list keeps scrolling.
        if (next !== current) collapse.value = next;
      },
      [activeIndexSV, nativeOffset, maxScrollOffset, restoreRequest, collapseRangeSV],
      [collapse as SharedValue<unknown>],
    );
    return () => stopMapper(mapper);
  }, [
    activeIndexSV,
    index,
    nativeOffset,
    maxScrollOffset,
    restoreRequest,
    collapseRangeSV,
    previousFrame,
    collapse,
    revealHeaderOnScroll,
    scrollRef,
  ]);

  const value = useMemo<TabPageContextValue>(
    () => ({ index, name, scrollRef, restoreRequest, maxScrollOffset }),
    [index, name, scrollRef, restoreRequest, maxScrollOffset],
  );

  return (
    <TabPageContext.Provider value={value}>
      {!mount ? (
        (placeholder ?? null)
      ) : windowed && Activity ? (
        <Activity mode={active ? 'visible' : 'hidden'}>{children}</Activity>
      ) : (
        children
      )}
    </TabPageContext.Provider>
  );
}
