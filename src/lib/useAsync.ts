import { useEffect, useState } from 'react'

export type AsyncState<T> =
  | { status: 'loading'; data: T | null; error: null }
  | { status: 'success'; data: T; error: null }
  | { status: 'error'; data: T | null; error: string }

export function useAsync<T>(factory: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<AsyncState<T>>({
    status: 'loading',
    data: null,
    error: null,
  })

  useEffect(() => {
    let cancelled = false
    // Keep prior data visible while refreshing so clicks/navigation feel instant.
    setState((prev) => ({ status: 'loading', data: prev.data, error: null }))
    factory()
      .then((data) => {
        if (!cancelled) setState({ status: 'success', data, error: null })
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setState((prev) => ({
            status: 'error',
            data: prev.data,
            error: error instanceof Error ? error.message : 'Something went wrong',
          }))
        }
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return state
}
