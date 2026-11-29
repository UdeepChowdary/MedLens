import type React from "react";

/**
 * Handles WAI-ARIA Tabs Pattern keyboard navigation (ArrowLeft, ArrowRight, Home, End)
 * with wraparound and automatic focus movement to the newly selected tab button.
 */
export function handleTabListKeyDown<T extends string>(
  e: React.KeyboardEvent<HTMLElement>,
  tabIds: readonly T[],
  currentTab: T,
  onSelect: (tab: T) => void,
  tabDomPrefix: string
): void {
  const currentIndex = tabIds.indexOf(currentTab);
  if (currentIndex === -1 || tabIds.length === 0) return;

  let nextIndex: number | null = null;
  if (e.key === "ArrowRight") {
    nextIndex = (currentIndex + 1) % tabIds.length;
  } else if (e.key === "ArrowLeft") {
    nextIndex = (currentIndex - 1 + tabIds.length) % tabIds.length;
  } else if (e.key === "Home") {
    nextIndex = 0;
  } else if (e.key === "End") {
    nextIndex = tabIds.length - 1;
  }

  if (nextIndex === null) return;
  e.preventDefault();
  const nextTab = tabIds[nextIndex];
  onSelect(nextTab);
  if (typeof document !== "undefined") {
    document.getElementById(`${tabDomPrefix}-tab-${nextTab}`)?.focus();
  }
}
