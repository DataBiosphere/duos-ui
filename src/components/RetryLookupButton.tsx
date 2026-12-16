import React, { useId } from 'react'
import Button from '@mui/material/Button'
import { useCountdown } from 'src/hooks/useCountdown'

interface RetryLookupButtonProps {
  /** Seconds to wait before a retry is allowed: the `Retry-After` of a 429, otherwise 0. */
  waitSeconds: number
  onRetry: () => void
}

/**
 * "Try again" for a failed lookup, off while a rate limit applies. It uses `aria-disabled`, not
 * `disabled`, so the button keeps focus while it waits. Give each failure its own `key`, so that the
 * wait starts again.
 */
export const RetryLookupButton = ({ waitSeconds, onRetry }: Readonly<RetryLookupButtonProps>) => {
  const left = useCountdown(waitSeconds)
  const waitId = useId()
  const waiting = left > 0
  return (
    <>
      <Button
        variant="outlined"
        aria-disabled={waiting || undefined}
        aria-describedby={waiting ? waitId : undefined}
        onClick={waiting ? undefined : onRetry}
        sx={{ fontSize: 'inherit', opacity: waiting ? 0.55 : 1 }}
      >
        Try again
      </Button>
      {waiting && (
        // Not announced each second: the alert around it is a live region.
        <span id={waitId} aria-live="off" style={{ marginLeft: '1rem' }}>
          {`You can try again in ${left} ${left === 1 ? 'second' : 'seconds'}.`}
        </span>
      )}
    </>
  )
}
