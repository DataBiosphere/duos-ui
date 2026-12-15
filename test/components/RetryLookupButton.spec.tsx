import React from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
import { RetryLookupButton } from 'src/components/RetryLookupButton'

describe('RetryLookupButton', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const tryAgain = () => screen.getByRole('button', { name: 'Try again' })
  const tick = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000))

  it('retries at once when there is no wait', () => {
    const onRetry = vi.fn()
    render(<RetryLookupButton waitSeconds={0} onRetry={onRetry} />)

    fireEvent.click(tryAgain())

    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(tryAgain()).not.toHaveAttribute('aria-disabled')
  })

  it('ignores clicks and counts down until the wait is over', async () => {
    const onRetry = vi.fn()
    render(<RetryLookupButton waitSeconds={2} onRetry={onRetry} />)

    fireEvent.click(tryAgain())
    expect(tryAgain()).toHaveAttribute('aria-disabled', 'true')
    // Not natively disabled, so a keyboard user can still reach it.
    expect(tryAgain()).toBeEnabled()
    expect(tryAgain()).toHaveAccessibleDescription('You can try again in 2 seconds.')

    await tick(1)
    fireEvent.click(tryAgain())
    expect(tryAgain()).toHaveAccessibleDescription('You can try again in 1 second.')
    expect(onRetry).not.toHaveBeenCalled()

    await tick(1)
    fireEvent.click(tryAgain())
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(/You can try again in/)).not.toBeInTheDocument()
  })

  it('starts the wait again for a new key', async () => {
    const { rerender } = render(<RetryLookupButton key={1} waitSeconds={2} onRetry={vi.fn()} />)
    await tick(2)
    expect(tryAgain()).not.toHaveAttribute('aria-disabled')

    rerender(<RetryLookupButton key={2} waitSeconds={2} onRetry={vi.fn()} />)

    expect(tryAgain()).toHaveAttribute('aria-disabled', 'true')
  })
})
