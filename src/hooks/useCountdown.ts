import { useEffect, useState } from 'react'

/**
 * Whole seconds left until `seconds` from mount have passed. Mount a new component for each new
 * countdown. Each timeout ends when the shown number must drop, measured from the deadline, so a
 * late or early timer never adds an extra second.
 */
export const useCountdown = (seconds: number): number => {
  const [left, setLeft] = useState(seconds)
  useEffect(() => {
    if (seconds <= 0) return
    const deadline = Date.now() + seconds * 1000
    let timer: ReturnType<typeof setTimeout>
    const step = () => {
      const ms = deadline - Date.now()
      const next = Math.max(0, Math.ceil(ms / 1000))
      setLeft(next)
      if (next > 0) timer = setTimeout(step, ms - (next - 1) * 1000)
    }
    timer = setTimeout(step, 1000)
    return () => clearTimeout(timer)
  }, [seconds])
  return left
}
