import {
  forwardRef,
  useCallback,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactElement,
  type Ref,
} from 'react';
import type { ScrollViewProps } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import type { FlashListProps, FlashListRef } from '@shopify/flash-list';
import Animated, { useScrollViewOffset } from 'react-native-reanimated';
import * as Reanimated from 'react-native-reanimated';
import {
  useCollapsingTabsContext,
  useTabPageContext,
  type TabListHandle,
  type TabScrollRef,
} from './context';
import {
  useRestoreTabOffset,
  useTabContentStyle,
  useTabScrollLifecycle,
} from './adapterUtils';
import { useRegisterTabList } from './hooks-internal';

// useScrollViewOffset was renamed to useScrollOffset; prefer the new name
// when present so Reanimated 4 users don't get deprecation warnings.
const useScrollOffsetCompat: typeof useScrollViewOffset =
  (Reanimated as { useScrollOffset?: typeof useScrollViewOffset })
    .useScrollOffset ?? useScrollViewOffset;

export type TabFlashListProps<ItemT> = Omit<
  FlashListProps<ItemT>,
  'renderScrollComponent'
>;

/**
 * Mutable box read by the injected scroll component, so its identity never
 * changes across renders (a new renderScrollComponent would remount
 * FlashList's underlying ScrollView and drop scroll position).
 */
type ScrollComponentBox = {
  scrollRef: TabScrollRef;
  paddingTop: number;
  lifecycle: {
    onScrollBeginDrag: NonNullable<ScrollViewProps['onScrollBeginDrag']>;
    onScrollEndDrag: NonNullable<ScrollViewProps['onScrollEndDrag']>;
    onMomentumScrollEnd: NonNullable<ScrollViewProps['onMomentumScrollEnd']>;
  };
};

function createScrollComponent(box: ScrollComponentBox) {
  return forwardRef<Animated.ScrollView, ScrollViewProps>(
    function TabFlashListScrollView(props, flashListRef) {
      const setRefs = useCallback((node: Animated.ScrollView | null) => {
        // Both FlashList's internal ref and our animated ref must point at
        // the real ScrollView: FlashList drives virtualization through its
        // ref, we drive UI-thread scrollTo through ours.
        (box.scrollRef as unknown as (n: Animated.ScrollView | null) => void)(
          node,
        );
        if (typeof flashListRef === 'function') flashListRef(node);
        else if (flashListRef)
          (flashListRef as MutableRefObject<Animated.ScrollView | null>).current =
            node;
      }, [flashListRef]);
      return (
        <Animated.ScrollView
          {...props}
          ref={setRefs}
          scrollIndicatorInsets={
            props.scrollIndicatorInsets ?? { top: box.paddingTop }
          }
          onScrollBeginDrag={(e) => {
            box.lifecycle.onScrollBeginDrag(e);
            props.onScrollBeginDrag?.(e);
          }}
          onScrollEndDrag={(e) => {
            box.lifecycle.onScrollEndDrag(e);
            props.onScrollEndDrag?.(e);
          }}
          onMomentumScrollEnd={(e) => {
            box.lifecycle.onMomentumScrollEnd(e);
            props.onMomentumScrollEnd?.(e);
          }}
        />
      );
    },
  );
}

function TabFlashListInner<ItemT>(
  {
    contentContainerStyle,
    maintainVisibleContentPosition,
    ...rest
  }: TabFlashListProps<ItemT>,
  ref: Ref<FlashListRef<ItemT>>,
) {
  const { offsets, paddingTop } = useCollapsingTabsContext();
  const { index, scrollRef } = useTabPageContext();

  const listRef = useRef<FlashListRef<ItemT> | null>(null);
  const setListRefs = useCallback(
    (node: FlashListRef<ItemT> | null) => {
      listRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref)
        (ref as MutableRefObject<FlashListRef<ItemT> | null>).current = node;
    },
    [ref],
  );

  const scrollToOffset = useCallback(
    (offset: number, animated = false) =>
      listRef.current?.scrollToOffset({ offset, animated }),
    [],
  );
  useRegisterTabList(
    useMemo<TabListHandle>(
      () => ({
        scrollToOffset: ({ offset, animated }) =>
          scrollToOffset(offset, animated ?? false),
      }),
      [scrollToOffset],
    ),
  );

  useRestoreTabOffset(scrollToOffset);

  // FlashList's own onScroll must keep flowing for virtualization, so the
  // offset is observed via the animated ref instead of an onScroll handler.
  useScrollOffsetCompat(
    scrollRef as Parameters<typeof useScrollViewOffset>[0],
    offsets[index],
  );

  const lifecycle = useTabScrollLifecycle({});

  const box = useRef<ScrollComponentBox>({
    scrollRef,
    paddingTop,
    lifecycle,
  }).current;
  box.scrollRef = scrollRef;
  box.paddingTop = paddingTop;
  box.lifecycle = lifecycle;
  const [ScrollComponent] = useState(() => createScrollComponent(box));

  // FlashList forwards this style to the native scroll component. Reserve the
  // full scroll range in its first layout, including when the list is empty.
  const mergedContentStyle = useTabContentStyle(contentContainerStyle);

  return (
    <FlashList
      {...rest}
      ref={setListRefs}
      renderScrollComponent={ScrollComponent}
      contentContainerStyle={mergedContentStyle}
      // mVCP issues animated corrective scrolls that fight tab-switch offset
      // sync; opt back in explicitly if you know you need it.
      maintainVisibleContentPosition={
        maintainVisibleContentPosition ?? { disabled: true }
      }
    />
  );
}

/**
 * FlashList v2 wired into the collapsing-tabs container.
 * Requires @shopify/flash-list >= 2 (New Architecture only).
 */
export const TabFlashList = forwardRef(TabFlashListInner) as <ItemT>(
  props: TabFlashListProps<ItemT> & { ref?: Ref<FlashListRef<ItemT>> },
) => ReactElement;
