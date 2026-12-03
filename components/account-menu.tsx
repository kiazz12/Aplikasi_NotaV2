'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronDown, LogOut } from 'lucide-react'

type AccountMenuProps = {
  name: string
  email: string
  placement: 'sidebar' | 'topbar'
  onSignOut: () => Promise<void>
}

export function AccountMenu({ name, email, placement, onSignOut }: AccountMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuId = `account-menu-${placement}`
  const initial = (name.trim().charAt(0) || email.trim().charAt(0) || 'N').toUpperCase()

  useEffect(() => {
    if (!isOpen) return

    function closeOnOutsideClick(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setIsOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false)
        triggerRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [isOpen])

  async function handleSignOut() {
    await onSignOut()
    setIsOpen(false)
  }

  return (
    <div className={`account-menu account-menu-${placement}`} ref={menuRef}>
      <button
        type="button"
        ref={triggerRef}
        className={placement === 'sidebar' ? 'profile-row' : 'account-avatar-button'}
        aria-label={`Buka menu akun ${name}`}
        aria-expanded={isOpen}
        aria-controls={menuId}
        onClick={() => setIsOpen((open) => !open)}
      >
        <span className="avatar" aria-hidden="true">{initial}</span>
        {placement === 'sidebar' && (
          <span className="profile-copy">
            <strong>{name}</strong>
            <small>{email}</small>
          </span>
        )}
        <ChevronDown aria-hidden="true" className={isOpen ? 'account-menu-chevron is-open' : 'account-menu-chevron'} size={15} />
      </button>
      <button className="account-menu-logout-direct" type="button" aria-label="Keluar dari akun" onClick={handleSignOut}>
        <LogOut aria-hidden="true" size={16} />
        {placement === 'topbar' ? 'Keluar' : 'Keluar dari akun'}
      </button>
      {isOpen && (
        <div className="account-menu-popover" id={menuId}>
          <div className="account-menu-identity">
            <strong>{name}</strong>
            <small>{email}</small>
          </div>
        </div>
      )}
    </div>
  )
}
