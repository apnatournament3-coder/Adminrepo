import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '../lib/utils'

export function useAsync<T>(loader: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await loaderRef.current()
      setData(result)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  useEffect(() => {
    void load()
  }, [load])

  return { data, loading, error, reload: load, setData }
}

export function useCountdown(target: string | Date | null | undefined) {
  const [seconds, setSeconds] = useState(() =>
    target ? Math.floor((new Date(target).getTime() - Date.now()) / 1000) : 0,
  )
  useEffect(() => {
    if (!target) return
    const tick = () => setSeconds(Math.floor((new Date(target).getTime() - Date.now()) / 1000))
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [target])
  return seconds
}

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} · Apka Tournament` : 'Apka Tournament'
  }, [title])
}
