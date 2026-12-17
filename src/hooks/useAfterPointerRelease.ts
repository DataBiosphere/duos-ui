import { useCallback, useEffect, useRef } from 'react'

// A touch tap's click can come in a later task than its release; a press that makes no click waits this long.
const RELEASE_WITHOUT_CLICK_MS = 300
// A release can go unreported (a context menu or a native select popup takes it), so no press holds longer.
const MAX_HOLD_MS = 3000

/**
 * Runs an update now, or, while a primary pointer is pressed, after the release and its click: a layout
 * change mid-click can move the control from under the cursor, and the click is then lost. Only the
 * latest update runs.
 */
export const useAfterPointerRelease = (): ((update: () => void) => void) => {
  const pressed = useRef(new Set<number>())
  // From a release until its click: an update that first arrives then must wait too.
  const awaitingClick = useRef(false)
  const pending = useRef<(() => void) | null>(null)
  const timers = useRef<{ flush?: number, maxHold?: number }>({})

  const cancelTimers = useCallback((): void => {
    window.clearTimeout(timers.current.flush)
    window.clearTimeout(timers.current.maxHold)
    timers.current = {}
  }, [])

  const isHolding = useCallback((): boolean => pressed.current.size > 0 || awaitingClick.current, [])

  const flush = useCallback((): void => {
    // A new press can start between a release and its timer.
    if (isHolding()) return
    cancelTimers()
    const update = pending.current
    pending.current = null
    update?.()
  }, [cancelTimers, isHolding])

  // Counts from the latest press, whether or not an update is held yet.
  const restartMaxHold = useCallback((): void => {
    window.clearTimeout(timers.current.maxHold)
    timers.current.maxHold = window.setTimeout(() => {
      pressed.current.clear()
      awaitingClick.current = false
      flush()
    }, MAX_HOLD_MS)
  }, [flush])

  useEffect(() => {
    const pointers = pressed.current
    const scheduleFlush = (delay: number): void => {
      window.clearTimeout(timers.current.flush)
      timers.current.flush = window.setTimeout(() => {
        awaitingClick.current = false
        flush()
      }, delay)
    }
    const releaseAll = (): void => {
      pointers.clear()
      awaitingClick.current = false
      flush()
    }
    const onDown = (event: PointerEvent): void => {
      if (event.button !== 0) return
      pointers.add(event.pointerId)
      restartMaxHold()
    }
    const onRelease = (event: PointerEvent): void => {
      // An untracked release (a secondary button, or a press already released) ends no press.
      if (!pointers.delete(event.pointerId)) return
      if (pointers.size === 0) {
        awaitingClick.current = true
        scheduleFlush(RELEASE_WITHOUT_CLICK_MS)
      }
    }
    // Capture phase on the window: the click already has its target when this runs.
    const onClick = (): void => {
      if (pointers.size === 0) scheduleFlush(0)
    }
    const options = { capture: true }
    window.addEventListener('pointerdown', onDown, options)
    window.addEventListener('pointerup', onRelease, options)
    window.addEventListener('pointercancel', onRelease, options)
    window.addEventListener('click', onClick, options)
    window.addEventListener('contextmenu', releaseAll, options)
    window.addEventListener('blur', releaseAll)
    return () => {
      window.removeEventListener('pointerdown', onDown, options)
      window.removeEventListener('pointerup', onRelease, options)
      window.removeEventListener('pointercancel', onRelease, options)
      window.removeEventListener('click', onClick, options)
      window.removeEventListener('contextmenu', releaseAll, options)
      window.removeEventListener('blur', releaseAll)
      cancelTimers()
      pending.current = null
      pointers.clear()
      awaitingClick.current = false
    }
  }, [flush, cancelTimers, restartMaxHold])

  return useCallback((update: () => void) => {
    if (!isHolding()) {
      cancelTimers()
      pending.current = null
      update()
      return
    }
    pending.current = update
  }, [cancelTimers, isHolding])
}
