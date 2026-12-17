import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useAfterPointerRelease } from 'src/hooks/useAfterPointerRelease'

// jsdom has no PointerEvent, so a plain event carries the fields the hook reads.
const pointer = (type: string, pointerId = 1, button = 0): void => {
  act(() => {
    window.dispatchEvent(Object.assign(new Event(type), { pointerId, button }))
  })
}

const windowEvent = (type: string): void => {
  act(() => {
    window.dispatchEvent(new Event(type))
  })
}

const advance = (ms: number): void => {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

describe('useAfterPointerRelease', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs the update at once when no pointer is pressed', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    result.current(update)

    expect(update).toHaveBeenCalledTimes(1)
  })

  it('holds the update while a pointer is pressed and runs it after the release', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    result.current(update)
    expect(update).not.toHaveBeenCalled()

    pointer('pointerup')
    // Not within the release itself, so the click that follows it still lands on the same target.
    expect(update).not.toHaveBeenCalled()
    act(() => {
      vi.runAllTimers()
    })
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('waits for every pressed pointer to be released', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown', 1)
    pointer('pointerdown', 2)
    result.current(update)
    pointer('pointerup', 1)
    advance(1000)
    expect(update).not.toHaveBeenCalled()

    pointer('pointercancel', 2)
    act(() => {
      vi.runAllTimers()
    })
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('keeps holding the update when a new press starts before the release timer runs', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    result.current(update)
    pointer('pointerup')
    pointer('pointerdown')
    advance(1000)
    expect(update).not.toHaveBeenCalled()

    pointer('pointerup')
    act(() => {
      vi.runAllTimers()
    })
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('runs the held update right after the click that follows the release', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    result.current(update)
    pointer('pointerup')
    windowEvent('click')
    expect(update).not.toHaveBeenCalled()

    advance(0)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('waits for a click that comes in a later task, as a touch tap\'s does', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    result.current(update)
    pointer('pointerup')
    advance(100)
    expect(update).not.toHaveBeenCalled()

    windowEvent('click')
    advance(0)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('holds an update that first arrives between a release and its late click', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    pointer('pointerup')
    result.current(update)
    expect(update).not.toHaveBeenCalled()

    windowEvent('click')
    advance(0)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('runs the held update shortly after a release that makes no click', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    result.current(update)
    pointer('pointerup')
    advance(299)
    expect(update).not.toHaveBeenCalled()

    advance(1)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('does not hold updates for a secondary button press', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown', 1, 2)
    result.current(update)

    expect(update).toHaveBeenCalledTimes(1)
  })

  it('runs a held update when a context menu opens, since it takes the release', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    result.current(update)
    windowEvent('contextmenu')

    expect(update).toHaveBeenCalledTimes(1)
  })

  it('runs a held update after the longest hold even if the release never comes', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    result.current(update)
    advance(2999)
    expect(update).not.toHaveBeenCalled()

    advance(1)
    expect(update).toHaveBeenCalledTimes(1)
    const next = vi.fn()
    result.current(next)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('measures the longest hold from the latest press', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown', 1)
    result.current(update)
    advance(1000)
    pointer('pointerup', 1)
    advance(100)
    pointer('pointerdown', 2)
    advance(2000)
    expect(update).not.toHaveBeenCalled()

    advance(1000)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('does not hold an update that first arrives after the press has lasted the longest hold', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    advance(3500)
    result.current(update)

    expect(update).toHaveBeenCalledTimes(1)
  })

  it('ignores a release whose press was not tracked', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown', 1, 2)
    pointer('pointerup', 1, 2)
    result.current(update)

    expect(update).toHaveBeenCalledTimes(1)
  })

  it('ignores a release that comes after a context menu already ended the press', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    windowEvent('contextmenu')
    pointer('pointerup')
    result.current(update)

    expect(update).toHaveBeenCalledTimes(1)
  })

  it('drops an older held update when a newer one runs before the release timer', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const older = vi.fn()
    const newer = vi.fn()

    pointer('pointerdown')
    result.current(older)
    pointer('pointerup')
    result.current(newer)
    act(() => {
      vi.runAllTimers()
    })

    expect(newer).toHaveBeenCalledTimes(1)
    expect(older).not.toHaveBeenCalled()
  })

  it('keeps holding through a click while another pointer is still pressed', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown', 1)
    pointer('pointerdown', 2)
    result.current(update)
    pointer('pointerup', 1)
    windowEvent('click')
    advance(0)
    expect(update).not.toHaveBeenCalled()

    pointer('pointerup', 2)
    windowEvent('click')
    advance(0)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('runs only the latest update that was held', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const first = vi.fn()
    const latest = vi.fn()

    pointer('pointerdown')
    result.current(first)
    result.current(latest)
    pointer('pointerup')
    act(() => {
      vi.runAllTimers()
    })

    expect(first).not.toHaveBeenCalled()
    expect(latest).toHaveBeenCalledTimes(1)
  })

  it('runs a held update when the window loses focus, since a release outside it can go unreported', () => {
    const { result } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    result.current(update)
    windowEvent('blur')

    expect(update).toHaveBeenCalledTimes(1)
    // The press ended with the focus, so the next update is not held.
    const next = vi.fn()
    result.current(next)
    expect(next).toHaveBeenCalledTimes(1)
  })

  it('drops a held update when the component unmounts', () => {
    const { result, unmount } = renderHook(() => useAfterPointerRelease())
    const update = vi.fn()

    pointer('pointerdown')
    result.current(update)
    unmount()
    pointer('pointerup')
    vi.runAllTimers()

    expect(update).not.toHaveBeenCalled()
  })

  it('returns the same function on every render', () => {
    const { result, rerender } = renderHook(() => useAfterPointerRelease())
    const first = result.current

    rerender()

    expect(result.current).toBe(first)
  })
})
