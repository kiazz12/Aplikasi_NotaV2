'use client'

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { upload } from '@vercel/blob/client'
import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/client'
import { PlanUpgradeDialog } from '@/components/plan-upgrade-dialog'
import { AccountMenu } from '@/components/account-menu'
import {
  ArrowDownLeft, ArrowUpRight, BarChart3, Bell, CalendarDays, Check, ChevronDown,
  CircleHelp, Download, FileImage, Filter, Home, LockKeyhole, Plus, Presentation, Search,
  ShieldCheck, Sparkles, TrendingUp, Upload, Wallet, X,
} from 'lucide-react'

type Transaction = {
  id: string
  user_id: string
  kind: 'income' | 'expense'
  amount: number
  category: string
  note: string
  occurred_on: string
  receipt_path: string | null
  created_at: string
}
type User = { id: string; email?: string; app_metadata: Record<string, unknown>; user_metadata: Record<string, unknown> }
type Subscription = { plan_interval: 'month' | 'year'; status: string; current_period_end: string | null; cancel_at_period_end: boolean }
type EntryKind = 'income' | 'expense'

const supabase = createClient()
const currency = (amount: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(amount)
const dateLabel = (value: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${value}T00:00:00`))
const jakartaDateParts = (value: string | Date) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Jakarta' }).formatToParts(value instanceof Date ? value : new Date(value))
const monthKeyInJakarta = (value: string | Date) => {
  const parts = jakartaDateParts(value)
  return `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}`
}
const todayInJakarta = () => {
  const parts = jakartaDateParts(new Date())
  return `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}-${parts.find((part) => part.type === 'day')?.value}`
}
const categories: Record<EntryKind, string[]> = {
  expense: ['Makanan', 'Transportasi', 'Belanja', 'Tagihan', 'Kesehatan', 'Hiburan', 'Lainnya'],
  income: ['Gaji', 'Usaha', 'Investasi', 'Hadiah', 'Lainnya'],
}
const monthKey = monthKeyInJakarta(new Date())

export default function LedgerApp() {
  const [user, setUser] = useState<User | null>(null)
  const [transactions, setTransactions] = useState<Transaction[]>([])
  const [profiles, setProfiles] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [presentationMode, setPresentationMode] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [authMessage, setAuthMessage] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [section, setSection] = useState<'ringkasan' | 'transaksi' | 'analitik' | 'admin'>('ringkasan')
  const [kind, setKind] = useState<EntryKind>('expense')
  const [formOpen, setFormOpen] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('Makanan')
  const [note, setNote] = useState('')
  const [date, setDate] = useState(todayInJakarta())
  const [receipt, setReceipt] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [filter, setFilter] = useState<'all' | EntryKind>('all')
  const [search, setSearch] = useState('')
  const [subscription, setSubscription] = useState<Subscription | null>(null)
  const [trialAvailable, setTrialAvailable] = useState(false)
  const [monthlyUsageCount, setMonthlyUsageCount] = useState(0)
  const [monthlyReceiptCount, setMonthlyReceiptCount] = useState(0)
  const syncedCheckoutSession = useRef<string | null>(null)

  const isAdmin = user?.app_metadata?.role === 'admin'
  const isSubscriptionActive = Boolean(subscription && ['active', 'trialing', 'past_due'].includes(subscription.status) && subscription.current_period_end && Date.parse(subscription.current_period_end) > Date.now())
  const isPremium = isAdmin || user?.app_metadata?.tier === 'premium' || isSubscriptionActive

  const loadUsage = useCallback(async () => {
    const [{ data: transactionTotal }, { data: receiptTotal }] = await Promise.all([
      supabase.rpc('current_user_month_transaction_count'),
      supabase.rpc('current_user_month_receipt_count'),
    ])
    if (transactionTotal !== null) setMonthlyUsageCount(Number(transactionTotal))
    if (receiptTotal !== null) setMonthlyReceiptCount(Number(receiptTotal))
  }, [])

  const loadData = useCallback(async (activeUser: User) => {
    const isAdminUser = activeUser.app_metadata?.role === 'admin'
    const transactionQuery = supabase.from('transactions').select('id,user_id,kind,amount,category,note,occurred_on,receipt_path,created_at').order('occurred_on', { ascending: false }).limit(isAdminUser ? 500 : 200)
    if (!isAdminUser) transactionQuery.eq('user_id', activeUser.id)
    const { data, error } = await transactionQuery
    if (error) { setNotice('Transaksi belum dapat dimuat. Coba segarkan halaman.'); return }
    setTransactions((data ?? []) as Transaction[])
    if (isAdminUser) {
      const { data: people } = await supabase.from('profiles').select('id,display_name').limit(500)
      setProfiles(Object.fromEntries((people ?? []).map((profile: { id: string; display_name: string }) => [profile.id, profile.display_name || 'Pengguna'])) as Record<string, string>)
    }
  }, [])

  const acceptUser = useCallback(async (activeUser: User | null) => {
    setUser(activeUser)
    if (!activeUser) {
      setTransactions([]); setSubscription(null); setTrialAvailable(false); setMonthlyUsageCount(0); setMonthlyReceiptCount(0); setLoading(false)
      const query = new URLSearchParams(window.location.search)
      if (query.get('auth') === 'confirmed') {
        setAuthMode('login')
        setAuthMessage('Email berhasil diverifikasi. Silakan masuk dengan akun Anda.')
        window.history.replaceState({}, '', window.location.pathname)
      } else if (query.get('auth') === 'error') {
        setAuthMode('login')
        setAuthMessage('Tautan konfirmasi tidak valid, sudah dipakai, atau kedaluwarsa. Minta tautan konfirmasi terbaru lalu buka melalui domain aplikasi ini.')
        window.history.replaceState({}, '', window.location.pathname)
      }
      return
    }

    const query = new URLSearchParams(window.location.search)
    if (query.get('billing') === 'cancelled') {
      setNotice('Pembayaran dibatalkan. Paket Gratis tetap tersedia.')
      window.history.replaceState({}, '', window.location.pathname)
    }

    const checkoutSessionId = query.get('session_id')
    if (checkoutSessionId && syncedCheckoutSession.current !== checkoutSessionId) {
      syncedCheckoutSession.current = checkoutSessionId
      try {
        const response = await fetch('/api/billing/sync', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ sessionId: checkoutSessionId }),
        })
        setNotice(response.ok ? 'Nota Pro berhasil diaktifkan.' : 'Pembayaran diterima. Status Pro sedang disinkronkan.')
      } catch {
        setNotice('Pembayaran diterima. Status Pro sedang disinkronkan.')
      }
      window.history.replaceState({}, '', window.location.pathname)
    }

    const [{ data: profile }, { data: currentSubscription }, { data: subscriptionHistory, error: subscriptionHistoryError }] = await Promise.all([
      supabase.from('profiles').select('id').eq('id', activeUser.id).maybeSingle(),
      supabase
        .from('subscriptions')
        .select('plan_interval,status,current_period_end,cancel_at_period_end')
        .eq('user_id', activeUser.id)
        .not('current_period_end', 'is', null)
        .order('current_period_end', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase.from('subscriptions').select('id').eq('user_id', activeUser.id).limit(1).maybeSingle(),
    ])
    if (!profile) await supabase.from('profiles').insert({ id: activeUser.id, display_name: String(activeUser.user_metadata?.display_name ?? activeUser.email?.split('@')[0] ?? '') })
    setSubscription(currentSubscription as Subscription | null)
    setTrialAvailable(!subscriptionHistoryError && !subscriptionHistory && activeUser.app_metadata?.tier !== 'premium' && activeUser.app_metadata?.role !== 'admin')
    await Promise.all([loadData(activeUser), loadUsage()])
    setLoading(false)
  }, [loadData, loadUsage])

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }: { data: { session: Session | null } }) => { if (active) void acceptUser(data.session?.user as User | null) })
    const { data: listener } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session: Session | null) => {
      if (active) window.setTimeout(() => { if (active) void acceptUser(session?.user as User | null) }, 0)
    })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [acceptUser])

  const thisMonth = transactions.filter((transaction) => transaction.occurred_on.slice(0, 7) === monthKey)
  const totalIncome = thisMonth.filter((transaction) => transaction.kind === 'income').reduce((sum, transaction) => sum + Number(transaction.amount), 0)
  const totalExpense = thisMonth.filter((transaction) => transaction.kind === 'expense').reduce((sum, transaction) => sum + Number(transaction.amount), 0)
  const remaining = Math.max(0, 10 - monthlyUsageCount)
  const receiptCount = monthlyReceiptCount
  const visibleTransactions = useMemo(() => transactions.filter((transaction) => (filter === 'all' || transaction.kind === filter) && `${transaction.note} ${transaction.category}`.toLowerCase().includes(search.toLowerCase())), [transactions, filter, search])

  async function handleAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setAuthBusy(true); setAuthMessage('')
    try {
      if (authMode === 'signup') {
        const emailRedirectTo = process.env.NEXT_PUBLIC_DEV_SUPABASE_REDIRECT_URL ?? `${window.location.origin}/auth/callback`
        const { data, error } = await supabase.auth.signUp({ email, password, options: {
          emailRedirectTo,
          data: { display_name: displayName.trim() },
        } })
        if (error) {
          const errorCode = error.code?.toLowerCase() ?? ''
          const errorMessage = error.message.toLowerCase()
          if (errorCode.includes('rate_limit') || errorMessage.includes('rate limit')) {
            setAuthMessage('Pengiriman email sedang mencapai batas sementara. Tunggu beberapa menit sebelum mencoba daftar lagi.')
          } else if (errorMessage.includes('password')) {
            setAuthMessage('Gunakan kata sandi yang lebih kuat (minimal 6 karakter).')
          } else {
            setAuthMessage('Pendaftaran gagal. Periksa email dan coba lagi.')
          }
        }
        else if (!data.session) setAuthMessage('Akun berhasil dibuat. Buka tautan konfirmasi di email untuk memverifikasi akun, lalu Anda akan diarahkan ke halaman masuk.')
        else await acceptUser(data.user as User)
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) setAuthMessage(error.message.toLowerCase().includes('confirm') ? 'Konfirmasi email Anda melalui tautan terbaru yang dikirim sebelum masuk.' : 'Email atau kata sandi tidak sesuai.')
        else await acceptUser(data.user as User)
      }
    } catch {
      setAuthMessage('Koneksi bermasalah. Periksa jaringan lalu coba lagi.')
    } finally {
      setAuthBusy(false)
    }
  }

  function openForm(selectedKind: EntryKind) {
    setKind(selectedKind); setCategory(categories[selectedKind][0]); setAmount(''); setNote(''); setReceipt(null); setDate(todayInJakarta()); setFormOpen(true)
  }

  async function saveTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !amount || Number(amount) <= 0) return
    if (!isPremium && monthlyUsageCount >= 10) { setNotice('Batas 10 transaksi gratis bulan ini sudah tercapai.'); setFormOpen(false); setPlanOpen(true); return }
    if (receipt && !isPremium && receiptCount >= 3) { setNotice('Batas 3 bukti transaksi gratis bulan ini sudah tercapai.'); setPlanOpen(true); return }
    setSaving(true)
    let receiptPath: string | null = null
    let transactionSaved = false
    try {
      if (receipt) {
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(receipt.type) || receipt.size > 5 * 1024 * 1024) { setNotice('Gunakan gambar JPG, PNG, atau WEBP maksimal 5 MB.'); return }
        const safeName = receipt.name.replace(/[^a-zA-Z0-9._-]/g, '-').slice(0, 100) || 'receipt'
        const uploadedReceipt = await upload(`receipts/${user.id}/${crypto.randomUUID()}-${safeName}`, receipt, {
          access: 'public',
          contentType: receipt.type,
          handleUploadUrl: '/api/receipts/upload',
        })
        receiptPath = uploadedReceipt.pathname
      }
      const { error } = await supabase.from('transactions').insert({ user_id: user.id, kind, amount: Number(amount), category, note: note.trim(), occurred_on: date, receipt_path: receiptPath })
      if (error) {
        if (receiptPath) await fetch('/api/receipts', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pathname: receiptPath }) })
        setNotice(error.code === '42501' ? 'Batas paket gratis tercapai untuk bulan ini.' : 'Catatan gagal disimpan. Coba lagi.')
      } else {
        transactionSaved = true
        setFormOpen(false); setNotice('Catatan berhasil disimpan.'); await Promise.all([loadData(user), loadUsage()])
      }
    } catch {
      if (!transactionSaved && receiptPath) await fetch('/api/receipts', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pathname: receiptPath }) }).catch(() => undefined)
      setNotice(transactionSaved ? 'Catatan tersimpan, tetapi daftar perlu dimuat ulang.' : 'Catatan gagal disimpan karena koneksi bermasalah. Coba lagi.')
    } finally {
      setSaving(false)
    }
  }

  async function exportCsv() {
    const rows = [['Tanggal','Jenis','Kategori','Catatan','Jumlah'], ...transactions.map((item) => [item.occurred_on, item.kind === 'income' ? 'Pemasukan' : 'Pengeluaran', item.category, item.note, String(item.amount)])]
    const csv = rows.map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(',')).join('\n')
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })); link.download = 'catatan-keuangan.csv'; link.click(); URL.revokeObjectURL(link.href)
  }

  async function openReceipt(path: string) {
    if (path.startsWith('receipts/')) {
      window.open(`/api/receipts/file?pathname=${encodeURIComponent(path)}`, '_blank', 'noopener,noreferrer')
      return
    }
    const { data, error } = await supabase.storage.from('transaction-receipts').createSignedUrl(path, 60)
    if (error || !data?.signedUrl) {
      setNotice('Bukti transaksi tidak dapat dibuka. Coba lagi.')
      return
    }
    window.open(data.signedUrl, '_blank', 'noopener,noreferrer')
  }

  async function signOut() {
    try {
      const { error } = await supabase.auth.signOut()
      if (error) {
        setNotice('Tidak dapat keluar dari akun. Periksa koneksi, lalu coba lagi.')
        return
      }
      setUser(null)
      setTransactions([])
      setProfiles({})
      setSubscription(null)
      setTrialAvailable(false)
      setSection('ringkasan')
    } catch {
      setNotice('Tidak dapat keluar dari akun. Periksa koneksi, lalu coba lagi.')
    }
  }

  if (loading) return <main className="loading-screen"><div className="loading-mark"><Wallet size={24} /></div><p>Menyiapkan ruang keuanganmu…</p></main>
  if (!user) return (
    <main className={`auth-shell${presentationMode ? ' presentation-mode' : ''}`}>
      <section className="auth-story"><a className="brand" href="#"><span className="brand-mark"><Wallet size={20}/></span>nota<span className="brand-dot">.</span></a><PresentationModeButton active={presentationMode} onToggle={() => setPresentationMode((active) => !active)}/><div className="auth-copy"><span className="eyebrow">CATAT. PAHAMI. BERTUMBUH.</span><h1>Uangmu, lebih<br/>mudah <em>dipahami.</em></h1><p>Satu tempat untuk mencatat pemasukan, pengeluaran, dan bukti transaksi tanpa ribet.</p><div className="auth-note"><span className="note-check"><Check size={15}/></span><span>{authMode === 'signup' ? 'Akun baru dapat mencoba Nota Pro gratis 7 hari.' : 'Catat dan pahami keuanganmu dengan lebih tenang.'}</span></div></div><div className="story-footer">KEUANGAN YANG TERASA LEBIH RINGAN.</div></section>
      <section className="auth-panel"><div className="auth-form-wrap"><span className="eyebrow">{authMode === 'login' ? 'SELAMAT DATANG KEMBALI' : 'MULAI PERJALANANMU'}</span><h2>{authMode === 'login' ? 'Masuk ke Nota' : 'Buat akun Nota'}</h2><p className="muted">{authMode === 'login' ? 'Kelola keuanganmu dengan lebih tenang.' : 'Mulai dengan paket gratis, lalu coba semua fitur Pro selama 7 hari.'}</p><form onSubmit={handleAuth} className="auth-form">{authMode === 'signup' && <label>Nama panggilan<input autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Nama kamu" required maxLength={80}/></label>}<label>Email<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@email.com" required/></label><label>Kata sandi<input type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Minimal 6 karakter" required/></label>{authMessage && <p className="auth-message" role="status">{authMessage}</p>}<button className="primary-button full-button" disabled={authBusy}>{authBusy ? 'Mohon tunggu…' : authMode === 'login' ? 'Masuk' : 'Buat akun'}</button></form><p className="auth-switch">{authMode === 'login' ? 'Belum punya akun?' : 'Sudah punya akun?'} <button onClick={() => { setAuthMode(authMode === 'login' ? 'signup' : 'login'); setAuthMessage('') }}>{authMode === 'login' ? 'Daftar gratis' : 'Masuk'}</button></p><div className="secure-note"><LockKeyhole size={14}/> Data akun dan transaksi terlindungi</div></div></section>
    </main>
  )

  return (
    <main className={`app-shell${presentationMode ? ' presentation-mode' : ''}`}>
      <aside className="sidebar"><a className="brand" href="#" onClick={(event) => { event.preventDefault(); setSection('ringkasan') }}><span className="brand-mark"><Wallet size={20}/></span>nota<span className="brand-dot">.</span></a><div className="workspace-label">RUANG KEUANGAN</div><nav className="side-nav" aria-label="Navigasi utama">
        <button className={section === 'ringkasan' ? 'nav-item active' : 'nav-item'} onClick={() => setSection('ringkasan')}><Home size={17}/>Ringkasan</button>
        <button className={section === 'transaksi' ? 'nav-item active' : 'nav-item'} onClick={() => setSection('transaksi')}><CalendarDays size={17}/>Semua catatan<span className="nav-count">{transactions.length}</span></button>
        <button className={section === 'analitik' ? 'nav-item active' : 'nav-item'} onClick={() => isPremium ? setSection('analitik') : setPlanOpen(true)}><BarChart3 size={17}/>Analitik {isPremium ? <span className="mini-pro">PRO</span> : <LockKeyhole className="nav-lock" size={13}/>}</button>
        {isAdmin && <button className={section === 'admin' ? 'nav-item active' : 'nav-item'} onClick={() => setSection('admin')}><ShieldCheck size={17}/>Panel admin</button>}
      </nav><div className="sidebar-spacer"/><div className={`plan-card ${isPremium ? 'plan-card-pro' : ''}`}><span className="plan-icon"><Sparkles size={17}/></span><div><strong>{isAdmin ? 'Akses admin' : isPremium ? 'Nota Pro' : 'Paket Gratis'}</strong><p>{isPremium ? 'Semua fitur terbuka' : `${remaining} transaksi tersisa bulan ini`}</p></div>{!isAdmin && <button aria-label={isPremium ? 'Kelola langganan Pro' : 'Lihat paket Pro'} onClick={() => setPlanOpen(true)}><ChevronDown size={16}/></button>}</div><AccountMenu placement="sidebar" name={String(user.user_metadata?.display_name ?? user.email?.split('@')[0] ?? 'Akun')} email={user.email ?? ''} onSignOut={signOut} /></aside>
      <section className="main-panel"><header className="topbar"><div><span className="eyebrow">RUANG KEUANGAN</span><span className="topbar-date">{new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</span></div><div className="top-actions"><PresentationModeButton active={presentationMode} onToggle={() => setPresentationMode((active) => !active)}/><button className="icon-button" aria-label="Bantuan" onClick={() => setNotice('Pilih pemasukan atau pengeluaran untuk mulai mencatat.') }><CircleHelp size={18}/></button><AccountMenu placement="topbar" name={String(user.user_metadata?.display_name ?? user.email?.split('@')[0] ?? 'Akun')} email={user.email ?? ''} onSignOut={signOut} /></div></header>
        <div className="content-area">
          {notice && <div className="notice" role="status">{notice}<button aria-label="Tutup pemberitahuan" onClick={() => setNotice('')}><X size={16}/></button></div>}
          {section === 'ringkasan' && <><div className="page-heading"><div><span className="eyebrow">DASHBOARD</span><h1>Selamat datang, {String(user.user_metadata?.display_name ?? user.email?.split('@')[0])}<span className="heading-period">.</span></h1><p>Ini ringkasan kondisi keuanganmu bulan ini.</p></div><button className="outline-button date-pill"><CalendarDays size={15}/> {new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date())}</button></div>
            <div className="summary-grid"><article className="balance-card"><div className="summary-label"><span>ARUS KAS BERSIH</span><span className="balance-icon"><Wallet size={17}/></span></div><strong>{currency(totalIncome - totalExpense)}</strong><p><span className="balance-dot"/> Periode {new Intl.DateTimeFormat('id-ID', { month: 'long' }).format(new Date())}</p><div className="balance-bottom"><span><TrendingUp size={14}/> {thisMonth.length} catatan</span><span>{isPremium ? 'Tanpa batas' : `${remaining} transaksi tersisa`}</span></div></article><article className="metric-card"><div className="metric-head"><span>Pemasukan</span><span className="metric-icon income-icon"><ArrowDownLeft size={17}/></span></div><strong>{currency(totalIncome)}</strong><small>Bulan ini</small><div className="metric-bar"><span className="income-bar" style={{ width: `${totalIncome + totalExpense ? Math.max(8, totalIncome / (totalIncome + totalExpense) * 100) : 8}%` }}/></div></article><article className="metric-card"><div className="metric-head"><span>Pengeluaran</span><span className="metric-icon expense-icon"><ArrowUpRight size={17}/></span></div><strong>{currency(totalExpense)}</strong><small>Bulan ini</small><div className="metric-bar"><span className="expense-bar" style={{ width: `${totalIncome + totalExpense ? Math.max(8, totalExpense / (totalIncome + totalExpense) * 100) : 8}%` }}/></div></article></div>
            <div className="section-heading"><div><h2>Tambah catatan</h2><p>Pilih jenis transaksi yang ingin dicatat.</p></div><span className="shortcut-hint">Hanya beberapa detik</span></div><div className="quick-actions"><button className="quick-action income-action" onClick={() => openForm('income')}><span className="quick-icon"><ArrowDownLeft size={21}/></span><span><strong>Catat pemasukan</strong><small>Uang masuk ke rekening</small></span><Plus size={17} className="quick-plus"/></button><button className="quick-action expense-action" onClick={() => openForm('expense')}><span className="quick-icon"><ArrowUpRight size={21}/></span><span><strong>Catat pengeluaran</strong><small>Uang keluar dari rekening</small></span><Plus size={17} className="quick-plus"/></button></div>
            <div className="section-heading transactions-heading"><div><h2>Transaksi terbaru</h2><p>Aktivitas keuangan terakhirmu.</p></div><button className="text-button" onClick={() => setSection('transaksi')}>Lihat semua <ArrowUpRight size={15}/></button></div><TransactionList items={transactions.slice(0, 5)} onReceipt={openReceipt}/>
            {!isPremium && <div className="usage-strip"><div className="usage-icon"><FileImage size={17}/></div><div className="usage-text"><strong>Bukti transaksi bulan ini</strong><span>{receiptCount} dari 3 bukti gratis digunakan</span></div><div className="usage-progress"><span style={{ width: `${Math.min(100, receiptCount / 3 * 100)}%` }}/></div><button onClick={() => setPlanOpen(true)}>{trialAvailable ? 'Coba Pro 7 hari' : 'Lihat Pro'}</button></div>}
          </>}
          {section === 'transaksi' && <><div className="page-heading"><div><span className="eyebrow">RIWAYAT KEUANGAN</span><h1>Semua catatan<span className="heading-period">.</span></h1><p>{transactions.length} transaksi tercatat</p></div><button className="primary-button" onClick={() => openForm('expense')}><Plus size={17}/> Catat baru</button></div><div className="filter-row"><div className="search-box"><Search size={16}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari kategori atau catatan" aria-label="Cari transaksi"/></div><button className={`filter-button ${filter === 'all' ? 'filter-active' : ''}`} onClick={() => setFilter('all')}><Filter size={15}/> Semua</button><button className={`filter-button ${filter === 'income' ? 'filter-active' : ''}`} onClick={() => setFilter('income')}>Pemasukan</button><button className={`filter-button ${filter === 'expense' ? 'filter-active' : ''}`} onClick={() => setFilter('expense')}>Pengeluaran</button>{isPremium && <button className="outline-button export-button" onClick={exportCsv}><Download size={15}/> Ekspor CSV</button>}</div><TransactionList items={visibleTransactions} onReceipt={openReceipt}/></>}
          {section === 'analitik' && <><div className="page-heading"><div><span className="eyebrow">WAWASAN KEUANGAN</span><h1>Analitik<span className="heading-period">.</span></h1><p>Pahami ke mana uangmu bergerak.</p></div><span className="pro-label"><Sparkles size={14}/> NOTA PRO</span></div><div className="analytics-layout"><article className="analytics-card"><h2>Ringkasan bulan ini</h2><p className="muted">Pemasukan dan pengeluaran</p><div className="chart-bars"><div className="chart-column"><span style={{ height: `${Math.max(12, totalIncome / Math.max(totalIncome, totalExpense, 1) * 100)}%` }}/><small>Pemasukan</small><strong>{currency(totalIncome)}</strong></div><div className="chart-column expense-column"><span style={{ height: `${Math.max(12, totalExpense / Math.max(totalIncome, totalExpense, 1) * 100)}%` }}/><small>Pengeluaran</small><strong>{currency(totalExpense)}</strong></div></div></article><article className="analytics-card"><h2>Kategori pengeluaran</h2><p className="muted">Bulan berjalan</p><div className="category-breakdown">{categories.expense.map((name) => { const total = thisMonth.filter((item) => item.kind === 'expense' && item.category === name).reduce((sum, item) => sum + Number(item.amount), 0); if (!total) return null; return <div className="category-line" key={name}><div><span>{name}</span><strong>{currency(total)}</strong></div><div className="category-track"><span style={{ width: `${Math.max(5, total / Math.max(totalExpense, 1) * 100)}%` }}/></div></div> })}{totalExpense === 0 && <div className="empty-state"><BarChart3 size={24}/><p>Catat pengeluaran untuk melihat rincian kategori.</p></div>}</div></article></div></>}
          {section === 'admin' && isAdmin && <><div className="page-heading"><div><span className="eyebrow">PENGELOLAAN</span><h1>Panel admin<span className="heading-period">.</span></h1><p>Pantau catatan transaksi di seluruh aplikasi.</p></div><span className="pro-label"><ShieldCheck size={15}/> ADMIN</span></div><div className="admin-stats"><article className="metric-card"><div className="metric-head"><span>Total transaksi</span><BarChart3 size={18}/></div><strong>{transactions.length}</strong><small>Terlihat dalam 500 catatan terbaru</small></article><article className="metric-card"><div className="metric-head"><span>Pengguna terdaftar</span><Wallet size={18}/></div><strong>{Object.keys(profiles).length}</strong><small>Profil terdaftar di Nota</small></article></div><div className="admin-notice"><ShieldCheck size={18}/><p>Panel admin hanya terlihat untuk akun yang memiliki <code>app_metadata.role = admin</code>. Izin akses divalidasi ulang melalui RLS Supabase.</p></div><TransactionList items={transactions} adminNames={profiles} onReceipt={openReceipt}/></>}
        </div><footer className="app-footer"><span>NOTA — KEUANGAN YANG TERASA LEBIH RINGAN.</span></footer>
      </section>
      <nav className="mobile-nav" aria-label="Navigasi bawah"><button onClick={() => setSection('ringkasan')} className={section === 'ringkasan' ? 'mobile-active' : ''}><Home size={18}/>Ringkasan</button><button onClick={() => setSection('transaksi')} className={section === 'transaksi' ? 'mobile-active' : ''}><CalendarDays size={18}/>Catatan</button><button onClick={() => isPremium ? setSection('analitik') : setPlanOpen(true)}><BarChart3 size={18}/>Analitik</button><button onClick={() => openForm('expense')}><span className="mobile-add"><Plus size={19}/></span>Tambah</button></nav>
      {formOpen && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}><section className="modal-card entry-modal" role="dialog" aria-modal="true" aria-labelledby="entry-title"><div className="modal-head"><div><span className="eyebrow">CATAT TRANSAKSI</span><h2 id="entry-title">Tambah catatan</h2></div><button className="icon-button" aria-label="Tutup" onClick={() => setFormOpen(false)}><X size={19}/></button></div><div className="kind-switch"><button className={kind === 'expense' ? 'kind-selected kind-expense' : ''} onClick={() => { setKind('expense'); setCategory(categories.expense[0]) }}><ArrowUpRight size={17}/>Pengeluaran</button><button className={kind === 'income' ? 'kind-selected kind-income' : ''} onClick={() => { setKind('income'); setCategory(categories.income[0]) }}><ArrowDownLeft size={17}/>Pemasukan</button></div><form className="entry-form" onSubmit={saveTransaction}><label>Jumlah transaksi<div className="amount-input"><span>Rp</span><input inputMode="numeric" type="number" min="1" step="1" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0" required/></div></label><div className="form-two"><label>Kategori<select value={category} onChange={(event) => setCategory(event.target.value)}>{categories[kind].map((item) => <option key={item}>{item}</option>)}</select></label><label>Tanggal<input type="date" value={date} onChange={(event) => setDate(event.target.value)} required/></label></div><label>Catatan <span className="optional">(opsional)</span><input value={note} onChange={(event) => setNote(event.target.value)} placeholder={kind === 'expense' ? 'Contoh: Makan siang' : 'Contoh: Gaji bulan Desember'} maxLength={240}/></label><label className="upload-label">Bukti transaksi <span className="optional">{isPremium ? '(maks. 5 MB)' : `(${Math.max(0, 3 - receiptCount)} tersisa bulan ini)`}</span><span className="upload-box"><Upload size={18}/><span>{receipt ? receipt.name : 'Pilih foto atau tarik ke sini'}<small>JPG, PNG, WEBP · Maks. 5 MB</small></span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setReceipt(event.target.files?.[0] ?? null)} aria-label="Unggah foto bukti transaksi"/></span></label>{!isPremium && receiptCount >= 3 && <p className="limit-hint">Kuota bukti gratis habis. <button type="button" onClick={() => setPlanOpen(true)}>Lihat Nota Pro</button></p>}<button className="primary-button full-button" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan catatan'}</button></form></section></div>}
      {planOpen && <PlanUpgradeDialog isPremium={isPremium} subscription={subscription} trialAvailable={trialAvailable} onClose={() => setPlanOpen(false)} />}
    </main>
  )
}

function PresentationModeButton({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className="presentation-toggle"
      aria-pressed={active}
      aria-label={active ? 'Matikan mode presentasi' : 'Aktifkan mode presentasi'}
      title={active ? 'Matikan mode presentasi' : 'Aktifkan mode presentasi'}
      onClick={onToggle}
    >
      <Presentation size={17} aria-hidden="true" />
      <span>{active ? 'Presentasi aktif' : 'Mode presentasi'}</span>
    </button>
  )
}

function TransactionList({ items, adminNames, onReceipt }: { items: Transaction[]; adminNames?: Record<string, string>; onReceipt: (path: string) => void }) {
  if (!items.length) return <div className="empty-state transaction-empty"><div className="empty-illustration"><Wallet size={22}/></div><strong>Belum ada transaksi</strong><p>Catatan yang kamu tambahkan akan muncul di sini.</p></div>
  return <div className="transaction-list">{items.map((item) => <article className="transaction-row" key={item.id}><span className={`transaction-icon ${item.kind === 'income' ? 'transaction-income' : 'transaction-expense'}`}>{item.kind === 'income' ? <ArrowDownLeft size={18}/> : <ArrowUpRight size={18}/>}</span><div className="transaction-info"><strong>{item.note || item.category}</strong><span>{item.category} <i/> {dateLabel(item.occurred_on)}{adminNames && <><i/> {adminNames[item.user_id] || `Akun ${item.user_id.slice(0, 6)}`}</>}</span></div><div className="transaction-amount"><strong className={item.kind === 'income' ? 'income-text' : ''}>{item.kind === 'income' ? '+' : '−'}{currency(Number(item.amount))}</strong><span>{item.kind === 'income' ? 'Pemasukan' : 'Pengeluaran'}</span></div>{item.receipt_path && <button className="receipt-button" title="Lihat bukti transaksi" aria-label="Lihat bukti transaksi" onClick={() => onReceipt(item.receipt_path!)}><FileImage size={17}/></button>}</article>)}</div>
}
