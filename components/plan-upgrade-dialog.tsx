'use client'

import { useRef, useState } from 'react'
import { Check, LockKeyhole, Sparkles, X } from 'lucide-react'
import { PRO_PLANS } from '@/lib/products'

type Subscription = {
  plan_interval?: 'month' | 'year'
  status: string
  current_period_end: string | null
  cancel_at_period_end?: boolean
}

export function PlanUpgradeDialog({
  isPremium,
  subscription,
  trialAvailable,
  onClose,
}: {
  isPremium: boolean
  subscription: Subscription | null
  trialAvailable: boolean
  onClose: () => void
}) {
  const [planId, setPlanId] = useState<string>(PRO_PLANS.monthly.id)
  const formatPrice = (amount: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount)
  const annualSavings = PRO_PLANS.monthly.amount * 12 - PRO_PLANS.yearly.amount
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const idempotencyKey = useRef<string | null>(null)

  async function openCheckout() {
    setBusy(true)
    setMessage('')
    idempotencyKey.current ??= crypto.randomUUID()

    try {
      const response = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ planId, idempotencyKey: idempotencyKey.current }),
      })
      const result = await response.json()
      if (!response.ok || typeof result.url !== 'string') {
        if (response.status < 500) idempotencyKey.current = null
        setMessage(result.error ?? 'Checkout belum dapat dibuka. Coba lagi.')
        setBusy(false)
        return
      }
      window.location.assign(result.url)
    } catch {
      setMessage('Koneksi terputus. Tekan tombol lagi untuk melanjutkan dengan aman.')
      setBusy(false)
    }
  }

  async function openPortal() {
    setBusy(true)
    setMessage('')
    try {
      const response = await fetch('/api/billing/portal', { method: 'POST' })
      const result = await response.json()
      if (!response.ok || typeof result.url !== 'string') {
        setMessage(result.error ?? 'Portal langganan belum dapat dibuka.')
        setBusy(false)
        return
      }
      window.location.assign(result.url)
    } catch {
      setMessage('Portal langganan belum dapat dibuka. Coba lagi.')
      setBusy(false)
    }
  }

  const endDate = subscription?.current_period_end
    ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' }).format(new Date(subscription.current_period_end))
    : null

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal-card plan-modal" role="dialog" aria-modal="true" aria-labelledby="plan-title">
        <button className="modal-close icon-button" aria-label="Tutup" onClick={onClose}><X size={19} /></button>
        <span className="plan-feature-icon"><Sparkles size={20} /></span>
        <span className="eyebrow">LEBIH BANYAK RUANG</span>
        <h2 id="plan-title">Catat tanpa batas.</h2>
        <p className="muted">{trialAvailable ? 'Nikmati semua fitur Nota Pro gratis selama 7 hari. Setelah itu, langganan dimulai sesuai paket yang kamu pilih.' : 'Paket gratis tetap bisa dipakai. Nota Pro membantu kamu mengelola keuangan dan melihat perkembangannya.'}</p>

        <div className="plan-compare">
          <div>
            <strong>Gratis</strong>
            <span>10 transaksi per bulan</span>
            <span>3 bukti transaksi per bulan</span>
            <span>Ringkasan keuangan</span>
          </div>
          <div className="compare-pro">
            <strong>Nota Pro</strong>
            <span><Check size={13} /> Transaksi tanpa batas</span>
            <span><Check size={13} /> Bukti transaksi tanpa batas</span>
            <span><Check size={13} /> Analitik & ekspor CSV</span>
            <span><Check size={13} /> Akses fitur Pro lainnya</span>
          </div>
        </div>

        {isPremium ? (
          <div className="subscription-active">
            <strong>Nota Pro aktif</strong>
            <span>{subscription?.cancel_at_period_end && endDate ? `Akses tersedia hingga ${endDate}.` : endDate ? `Perpanjangan berikutnya ${endDate}.` : 'Semua fitur Pro terbuka.'}</span>
          </div>
        ) : (
          <div className="billing-options" role="group" aria-label="Pilih periode langganan">
            <button type="button" className={planId === PRO_PLANS.monthly.id ? 'billing-option billing-option-active' : 'billing-option'} aria-pressed={planId === PRO_PLANS.monthly.id} onClick={() => setPlanId(PRO_PLANS.monthly.id)}>
              <span>Bulanan</span><strong>{formatPrice(PRO_PLANS.monthly.amount)}</strong><small>{trialAvailable ? '7 hari gratis, lalu ditagih bulanan' : 'Ditagih setiap bulan'}</small>
            </button>
            <button type="button" className={planId === PRO_PLANS.yearly.id ? 'billing-option billing-option-active' : 'billing-option'} aria-pressed={planId === PRO_PLANS.yearly.id} onClick={() => setPlanId(PRO_PLANS.yearly.id)}>
              <span>Tahunan</span><strong>{formatPrice(PRO_PLANS.yearly.amount)}</strong><small>{trialAvailable ? `7 hari gratis, lalu ditagih tahunan · hemat ${formatPrice(annualSavings)}` : `Hemat ${formatPrice(annualSavings)} per tahun · setara 11 bulan`}</small>
            </button>
          </div>
        )}

        {message && <p className="billing-message" role="alert">{message}</p>}
        {isPremium && subscription ? (
          <button className="primary-button full-button" onClick={openPortal} disabled={busy}>{busy ? 'Membuka portal…' : 'Kelola langganan'}</button>
        ) : isPremium ? (
          <button className="primary-button full-button" onClick={onClose}>Kembali ke Nota</button>
        ) : (
          <button className="primary-button full-button" onClick={openCheckout} disabled={busy}>{busy ? 'Menyiapkan pembayaran…' : trialAvailable ? 'Mulai uji coba gratis 7 hari' : 'Upgrade ke Nota Pro'}</button>
        )}
        <p className="plan-footnote"><LockKeyhole size={14} /> {trialAvailable ? 'Metode pembayaran diperlukan. Tidak ada tagihan selama 7 hari; setelahnya paket diperpanjang otomatis. Batalkan kapan saja sebelum masa uji coba berakhir.' : 'Pembayaran diproses oleh Stripe. Paket diperpanjang otomatis sesuai periode.'}</p>
      </section>
    </div>
  )
}
