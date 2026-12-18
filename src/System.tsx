import { useEffect, useState } from 'react'
import { call, desktop, report } from './store'
import type { Metrics } from '../shared/bridge'
export function System() {
  const [metrics, set] = useState<Metrics>()
  useEffect(() => {
    if (!desktop) return
    const update = () => void call('system', {}).then(set).catch(report)
    update()
    const timer = setInterval(update, 4000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="metrics">
      {metrics ? (
        <>
          <p>
            {metrics.platform} · {metrics.cpu}
          </p>
          <progress max={metrics.memory} value={metrics.memory - metrics.free} />
          <p>
            {((metrics.memory - metrics.free) / 2 ** 30).toFixed(1)} of{' '}
            {(metrics.memory / 2 ** 30).toFixed(1)} GB in use
          </p>
          <b>
            Interlay {metrics.version} · {metrics.processMB} MB · {metrics.cpuPercent.toFixed(1)}% CPU
          </b>
        </>
      ) : (
        <p>
          {desktop
            ? 'Reading device metrics…'
            : 'Browser · ' +
              navigator.hardwareConcurrency +
              ' logical processors. Full device metrics are available in Interlay Desktop.'}
        </p>
      )}
    </div>
  )
}
