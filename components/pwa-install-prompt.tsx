'use client'

import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

export function PwaInstallPrompt() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [isIos, setIsIos] = useState(false)
  const [isInstalled, setIsInstalled] = useState(false)
  const [showIosHelp, setShowIosHelp] = useState(false)

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/service-worker.js').catch(() => undefined)
    }

    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true
    setIsInstalled(standalone)
    setIsIos(/iPad|iPhone|iPod/.test(navigator.userAgent) && !standalone)

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleInstalled = () => {
      setIsInstalled(true)
      setInstallPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  async function installApp() {
    if (!installPrompt) {
      setShowIosHelp(true)
      return
    }
    await installPrompt.prompt()
    const choice = await installPrompt.userChoice
    if (choice.outcome === 'accepted') setIsInstalled(true)
    setInstallPrompt(null)
  }

  if (isInstalled || (!installPrompt && !isIos)) return null

  return (
    <>
      <button
        type="button"
        onClick={installApp}
        className="fixed bottom-20 right-4 z-50 inline-flex size-11 items-center justify-center gap-2 rounded-full bg-primary p-3 text-sm font-medium !text-primary-foreground shadow-lg transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:bottom-4 sm:w-auto sm:justify-start sm:px-4"
      >
        <Download aria-hidden="true" className="size-4 shrink-0" />
        <span className="sr-only sm:not-sr-only">Pasang Nota</span>
      </button>
      {showIosHelp && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-foreground/40 p-4 sm:items-center" onClick={() => setShowIosHelp(false)}>
          <section
            aria-labelledby="pwa-install-title"
            aria-modal="true"
            className="w-full max-w-sm rounded-2xl border border-border bg-background p-5 text-foreground shadow-xl"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold" id="pwa-install-title">Pasang Nota di iPhone</h2>
              <button type="button" aria-label="Tutup petunjuk" onClick={() => setShowIosHelp(false)} className="rounded-md p-2 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Buka halaman ini di Safari, ketuk tombol Bagikan, lalu pilih <span className="font-medium text-foreground">Tambahkan ke Layar Utama</span>.
            </p>
          </section>
        </div>
      )}
    </>
  )
}
