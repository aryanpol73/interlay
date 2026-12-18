import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import { call, desktop, errorText } from './store'
import { IconButton } from './ui'
import type { Props } from './project'
GlobalWorkerOptions.workerSrc = worker
export default function PDF({ space: a, panel: p }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [doc, set] = useState<PDFDocumentProxy>(),
    [page, go] = useState(1),
    [error, err] = useState('')
  async function open(data: Uint8Array) {
    try {
      const pdf = await getDocument({ data }).promise
      err('')
      go(1)
      set(pdf)
    } catch (e) {
      err(errorText(e))
    }
  }
  useEffect(() => {
    if (desktop && a.root && p.path)
      void call('read', { token: a.root.token, path: p.path })
        .then((r) => open(Uint8Array.from(atob(r.data), (v) => v.charCodeAt(0))))
        .catch((e) => err(errorText(e)))
  }, [a.root?.token, p.path])
  useEffect(
    () => () => {
      void doc?.loadingTask.destroy()
    },
    [doc],
  )
  useEffect(() => {
    let stopped = false,
      cancel = () => {}
    if (doc)
      void doc
        .getPage(page)
        .then(async (p) => {
          if (stopped || !canvas.current) return
          const el = canvas.current,
            viewport = p.getViewport({ scale: Math.min(2, 1600 / p.getViewport({ scale: 1 }).width) })
          el.width = viewport.width
          el.height = viewport.height
          const task = p.render({ canvas: el, viewport })
          cancel = () => task.cancel()
          await task.promise
        })
        .catch((e) => {
          if (!stopped) err(errorText(e))
        })
    return () => {
      stopped = true
      cancel()
    }
  }, [doc, page])
  return (
    <div className="pdf">
      <input
        type="file"
        accept=".pdf"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void f.arrayBuffer().then((b) => open(new Uint8Array(b)))
        }}
      />
      {error && <p>{error}</p>}
      {doc && (
        <div className="row">
          <IconButton
            label="Previous page"
            icon={ArrowLeft}
            disabled={page <= 1}
            onClick={() => go(page - 1)}
          />
          {page} / {doc.numPages}
          <IconButton
            label="Next page"
            icon={ArrowRight}
            disabled={page >= doc.numPages}
            onClick={() => go(page + 1)}
          />
        </div>
      )}
      <canvas ref={canvas} />
    </div>
  )
}
