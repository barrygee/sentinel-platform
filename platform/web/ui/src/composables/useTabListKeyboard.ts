/**
 * `useTabListKeyboard` — the keyboard model for a `role="tablist"`: one tab is in
 * the Tab order at a time, and the arrow keys, Home and End move between tabs and
 * show the one they land on.
 *
 * Like `useRadioGroupKeyboard` it is DOM-driven and stateless: the tab to focus is
 * found from the event target's own `[role="tablist"]`, so callers need no refs.
 */
export interface TabListKeyboardOptions {
  /** Number of tabs in the list. */
  tabCount: () => number
  /** Show the tab at this index: the same action as clicking it. */
  select: (tabIndex: number) => void
}

export interface TabListKeyboard {
  /** Bind as `@keydown` on the tab at this index. */
  onTabKeydown: (event: KeyboardEvent, tabIndex: number) => void
}

/** Create the key bindings for one tab list. */
export function useTabListKeyboard({ tabCount, select }: TabListKeyboardOptions): TabListKeyboard {
  function onTabKeydown(event: KeyboardEvent, tabIndex: number): void {
    const count = tabCount()
    const targets: Record<string, number> = {
      ArrowRight: (tabIndex + 1) % count,
      ArrowLeft: (tabIndex - 1 + count) % count,
      Home: 0,
      End: count - 1,
    }
    const targetIndex = targets[event.key]
    if (targetIndex === undefined) return
    event.preventDefault()
    select(targetIndex)
    const tabList = (event.currentTarget as HTMLElement).closest('[role="tablist"]')
    tabList?.querySelectorAll<HTMLElement>('[role="tab"]')[targetIndex]?.focus()
  }

  return { onTabKeydown }
}
