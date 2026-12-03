'use client'

import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

type InstallPlatform = 'ios' | 'android' | 'desktop'

export function PwaInstallPrompt() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const [platform, setPlatform] = useState<InstallPlatform>('desktop')
  const [isInstalled, setIsInstalled] = useState(false)
  const [showInstallHelp, setShowInstallHelp] = useState(false)
  const [installMessage, setInstallMessage] = useState('')

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/service-worker.js').catch(() => {
        setInstallMessage('Pemasangan belum siap. Periksa koneksi, lalu muat ulang halaman sebelum mencoba lagi.')
      })
    }

    const standalone = window.matchMedia('(display-mode: standalone)').matches
      || (navigator as Navigator & { standalone?: boolean }).standalone === true
    const isAppleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    setIsInstalled(standalone)
    setPlatform(isAppleMobile ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop')

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const handleInstalled = () => {
      setIsInstalled(true)
      setInstallPrompt(null)
      setShowInstallHelp(false)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall)
    window.addEventListener('appinstalled', handleInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall)
      window.removeEventListener('appinstalled', handleInstalled)
    }
  }, [])

  async function installApp() {
    setInstallMessage('')
    if (!installPrompt) {
      setShowInstallHelp(true)
      return
    }

    try {
      await installPrompt.prompt()
      const choice = await installPrompt.userChoice
      if (choice.outcome === 'accepted') setIsInstalled(true)
      else {
        setInstallMessage('Prompt pemasangan ditutup. Kamu tetap bisa memasang Nota melalui menu browser.')
        setShowInstallHelp(true)
      }
    } catch {
      setInstallMessage('Prompt pemasangan tidak tersedia dari browser saat ini. Ikuti petunjuk pemasangan manual.')
      setShowInstallHelp(true)
    } finally {
      setInstallPrompt(null)
    }
  }

  if (isInstalled) return null

  const instructions = platform === 'ios'
    ? <>Buka Nota di <strong>Safari</strong>, ketuk tombol <strong>Bagikan</strong>, lalu pilih <strong>Tambahkan ke Layar Utama</strong>.</>
    : platform === 'android'
      ? <>Buka menu <strong>titik tiga</strong> di Chrome, lalu pilih <strong>Install app</strong> atau <strong>Tambahkan ke layar utama</strong>.</>
      : <>Gunakan ikon <strong>Install</strong> di bilah alamat browser, atau buka menu browser lalu pilih <strong>Install Nota</strong>.</>

  return (
    <>
      <button
        type="button"
        onClick={installApp}
        aria-label="Pasang Nota sebagai aplikasi"
        className="fixed bottom-20 right-4 z-50 inline-flex size-11 items-center justify-center gap-2 rounded-full bg-primary p-3 text-sm font-medium !text-primary-foreground shadow-lg transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:bottom-4 sm:w-auto sm:justify-start sm:px-4"
      >
        <Download aria-hidden="true" className="size-4 shrink-0" />
        <span className="sr-only sm:not-sr-only">Pasang Nota</span>
      </button>
      {installMessage && <p aria-live="polite" className="sr-only">{installMessage}</p>}
      {showInstallHelp && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-foreground/40 p-4 sm:items-center" onClick={() => setShowInstallHelp(false)}>
          <section
            aria-labelledby="pwa-install-title"
            aria-modal="true"
            className="w-full max-w-sm rounded-2xl border border-border bg-background p-5 text-foreground shadow-xl"
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold" id="pwa-install-title">Pasang Nota di perangkatmu</h2>
              <button type="button" aria-label="Tutup petunjuk" onClick={() => setShowInstallHelp(false)} className="rounded-md p-2 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <X aria-hidden="true" className="size-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">{instructions}</p>
            {installMessage && <p className="mt-3 text-sm leading-relaxed text-muted-foreground" role="status">{installMessage}</p>}
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Browser meminta konfirmasi sebelum aplikasi dipasang. Buka Nota melalui HTTPS dan gunakan browser terbaru.</p>
          </section>
        </div>
      )}
    </>
  )
}
