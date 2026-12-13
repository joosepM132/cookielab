import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { Button, Input } from './ui'

export function feedbackUrl(token: string) {
  return `${window.location.origin}/t/${token}`
}

/** QR-kood avalikule tagasisidelehele; allalaadimine PNG-na printimiseks. */
export default function QrCode({ token, label }: { token: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [copied, setCopied] = useState(false)
  const url = feedbackUrl(token)

  useEffect(() => {
    if (canvas.current) QRCode.toCanvas(canvas.current, url, { width: 220, margin: 2, errorCorrectionLevel: 'M' })
  }, [url])

  function download() {
    // Prinditav versioon: QR + toote nimi all
    const c = document.createElement('canvas')
    c.width = 600
    c.height = 680
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, c.width, c.height)
    const qr = document.createElement('canvas')
    QRCode.toCanvas(qr, url, { width: 560, margin: 1 }).then(() => {
      ctx.drawImage(qr, 20, 20)
      ctx.fillStyle = '#111'
      ctx.font = '600 28px "IBM Plex Sans", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(label, 300, 620)
      ctx.font = '20px "IBM Plex Sans", sans-serif'
      ctx.fillText('Anna tagasisidet – skaneeri kood', 300, 655)
      const a = document.createElement('a')
      a.href = c.toDataURL('image/png')
      a.download = `tagasiside-${label.replace(/\s+/g, '-').toLowerCase()}.png`
      a.click()
    })
  }

  return (
    <div className="flex flex-col items-center gap-3">
      <canvas ref={canvas} className="rounded border border-neutral-200" />
      <div className="flex w-full gap-2">
        <Input readOnly value={url} onFocus={(e) => e.target.select()} />
        <Button
          size="md"
          onClick={() => {
            navigator.clipboard.writeText(url)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? 'Kopeeritud' : 'Kopeeri'}
        </Button>
      </div>
      <div className="flex gap-2">
        <Button variant="primary" onClick={download}>Laadi alla PNG</Button>
        <a href={url} target="_blank" rel="noreferrer"><Button>Ava leht</Button></a>
      </div>
    </div>
  )
}
