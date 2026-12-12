import { useCallback, useEffect, useMemo, useRef } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewProps,
} from 'react-native';
import { useCollapsingTabsContext, useTabPageContext } from './context';

function numeric(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * Merges the container's layout requirements into a user-provided
 * contentContainerStyle: top padding so content starts below header + tab
 * bar, and (optionally) a minHeight so even short tabs can fully collapse
 * the header.
 */
export function useTabContentStyle(
  contentContainerStyle: StyleProp<ViewStyle> | undefined,
  { minHeight = true }: { minHeight?: boolean } = {},
): ViewStyle {
  const { paddingTop, collapseRange, containerHeight } =
    useCollapsingTabsContext();

  return useMemo<ViewStyle>(() => {
    const user = StyleSheet.flatten(contentContainerStyle) ?? {};
    const userTop = numeric(
      user.paddingTop ?? user.paddingVertical ?? user.padding,
    );
    const merged: ViewStyle = {
      ...user,
      paddingTop: paddingTop + userTop,
    };
    if (minHeight) {
      return {
        ...merged,
        minHeight: Math.max(numeric(user.minHeight), containerHeight + collapseRange),
      };
    }
    return merged;
  }, [
    contentContainerStyle,
    paddingTop,
    containerHeight,
    collapseRange,
    minHeight,
  ]);
}

type ScrollEvent = NativeSyntheticEvent<NativeScrollEvent>;

type UserScrollHandlers = {
  onScrollBeginDrag?: (e: ScrollEvent) => void;
  onScrollEndDrag?: (e: ScrollEvent) => void;
  onMomentumScrollEnd?: (e: ScrollEvent) => void;
};

/**
 * JS-thread scroll lifecycle handlers for adapters whose scroll offset is
 * tracked elsewhere (e.g. LegendList's sharedValues): cancel header
 * drag/snap animations when the user grabs the list, snap on rest.
 */
export function useTabScrollLifecycle(user: UserScrollHandlers) {
  const { cancelHeaderAnimations, maybeSnap } = useCollapsingTabsContext();
  const { restoreRequest } = useTabPageContext();
  const userRef = useRef(user);
  userRef.current = user;

  const onScrollBeginDrag = useCallback(
    (e: ScrollEvent) => {
      restoreRequest.value = null;
      cancelHeaderAnimations();
      userRef.current.onScrollBeginDrag?.(e);
    },
    [cancelHeaderAnimations, restoreRequest],
  );
  const onScrollEndDrag = useCallback(
    (e: ScrollEvent) => {
      const vy = e.nativeEvent.velocity?.y ?? 0;
      if (Math.abs(vy) < 0.05) maybeSnap();
      userRef.current.onScrollEndDrag?.(e);
    },
    [maybeSnap],
  );
  const onMomentumScrollEnd = useCallback(
    (e: ScrollEvent) => {
      maybeSnap();
      userRef.current.onMomentumScrollEnd?.(e);
    },
    [maybeSnap],
  );

  return { onScrollBeginDrag, onScrollEndDrag, onMomentumScrollEnd };
}

/** Rebinds list refs when refresh replaces the native scroller. */
export function useRefreshScrollRef(
  syncScrollRef: () => void,
  {
    onRefresh,
    refreshControl,
  }: { onRefresh?: unknown; refreshControl?: unknown },
) {
  const hasRefreshControl = onRefresh != null || refreshControl != null;

  useEffect(() => {
    // The outer list survives this transition, so its ref callback does not run.
    syncScrollRef();
  }, [hasRefreshControl, syncScrollRef]);
}

/** Publish real scroll bounds once both the native viewport and content have laid out. */
export function useTabScrollLayout(user: Pick<ScrollViewProps, 'onLayout' | 'onContentSizeChange'>) {
  const { maxScrollOffset } = useTabPageContext();
  const viewport = useRef(0);
  const content = useRef<number | null>(null);
  const update = useCallback(() => {
    maxScrollOffset.value =
      viewport.current > 0 && content.current !== null
        ? Math.max(0, content.current - viewport.current)
        : null;
  }, [maxScrollOffset]);

  return {
    onLayout: useCallback<NonNullable<ScrollViewProps['onLayout']>>((event) => {
      viewport.current = event.nativeEvent.layout.height;
      update();
      user.onLayout?.(event);
    }, [update, user.onLayout]),
    onContentSizeChange: useCallback<NonNullable<ScrollViewProps['onContentSizeChange']>>((width, height) => {
      content.current = height;
      update();
      user.onContentSizeChange?.(width, height);
    }, [update, user.onContentSizeChange]),
  };
}

/**
 * Compatibility for custom adapters that don't publish native layout. Built-in
 * adapters use useTabScrollLayout so a lazy list can wait for real bounds.
 */
export function useRestoreTabOffset(
  scrollToOffset: (offset: number) => void,
) {
  const { maxScrollOffset, restoreRequest, scrollRef } = useTabPageContext();
  const fnRef = useRef(scrollToOffset);
  fnRef.current = scrollToOffset;

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      if (!scrollRef.current && restoreRequest.value) {
        fnRef.current(restoreRequest.value.offset);
      }
      maxScrollOffset.value = Infinity;
    });
    return () => cancelAnimationFrame(id);
  }, [maxScrollOffset, restoreRequest, scrollRef]);
}
