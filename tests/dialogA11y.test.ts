import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createDialogA11yManager } from '../src/hooks/useDialogA11y.ts'

/* -------------------------------------------------------------------------- */
/* Minimal DOM harness for Node-only unit testing (zero external test deps)   */
/* -------------------------------------------------------------------------- */

interface MockKeyboardEvent {
  key: string
  shiftKey: boolean
  defaultPrevented: boolean
  preventDefault: () => void
}

class MockElement {
  tagName: string
  id: string
  disabled = false
  inert = false
  isConnected = true
  parent: MockElement | null = null
  children: MockElement[] = []
  private attrs = new Map<string, string>()
  private doc: MockDocument

  constructor(doc: MockDocument, tagName: string, id = '') {
    this.doc = doc
    this.tagName = tagName.toUpperCase()
    this.id = id
  }

  appendChild(child: MockElement): MockElement {
    child.parent = this
    this.children.push(child)
    return child
  }

  setAttribute(name: string, value: string): void {
    this.attrs.set(name, value)
    if (name === 'disabled') this.disabled = true
    if (name === 'inert') this.inert = true
  }

  removeAttribute(name: string): void {
    this.attrs.delete(name)
    if (name === 'disabled') this.disabled = false
    if (name === 'inert') this.inert = false
  }

  getAttribute(name: string): string | null {
    return this.attrs.get(name) ?? null
  }

  hasAttribute(name: string): boolean {
    return this.attrs.has(name)
  }

  contains(other: unknown): boolean {
    let cur = other as MockElement | null
    while (cur) {
      if (cur === this) return true
      cur = cur.parent
    }
    return false
  }

  closest(selector: string): MockElement | null {
    const wantsInert = selector.includes('[inert]')
    const wantsHidden = selector.includes('[hidden]')
    const matches = (el: MockElement) =>
      (wantsInert && (el.inert || el.hasAttribute('inert'))) ||
      (wantsHidden && el.hasAttribute('hidden'))

    if (matches(this)) return this
    let cur: MockElement | null = this.parent
    while (cur) {
      if (matches(cur)) return cur
      cur = cur.parent
    }
    return null
  }

  focus(): void {
    // Match real browser behavior: cannot focus elements inside an inert subtree
    if (this.closest('[inert]')) return
    if (this.disabled) return
    this.doc.activeElement = this
  }

  querySelectorAll(_selector: string): MockElement[] {
    const results: MockElement[] = []
    const visit = (node: MockElement) => {
      for (const child of node.children) {
        const isFocusableTag =
          child.tagName === 'BUTTON' ||
          child.tagName === 'INPUT' ||
          child.tagName === 'SELECT' ||
          child.tagName === 'TEXTAREA' ||
          (child.tagName === 'A' && child.hasAttribute('href'))
        const tabIndex = child.getAttribute('tabindex')
        const hasPositiveOrZeroTabIndex = tabIndex !== null && tabIndex !== '-1'
        if ((isFocusableTag || hasPositiveOrZeroTabIndex) && !child.disabled) {
          results.push(child)
        }
        visit(child)
      }
    }
    visit(this)
    return results
  }
}

class MockDocument {
  body: MockElement
  root: MockElement
  activeElement: MockElement | null = null
  private listeners = new Map<string, Set<(event: KeyboardEvent) => void>>()

  constructor() {
    this.body = new MockElement(this, 'body')
    this.root = new MockElement(this, 'div', 'root')
    this.body.appendChild(this.root)
  }

  getElementById(id: string): MockElement | null {
    return id === 'root' ? this.root : null
  }

  addEventListener(type: string, listener: (event: KeyboardEvent) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(listener)
  }

  removeEventListener(type: string, listener: (event: KeyboardEvent) => void): void {
    this.listeners.get(type)?.delete(listener)
  }

  dispatchKeyDown(key: string, shiftKey = false): MockKeyboardEvent {
    const event: MockKeyboardEvent = {
      key,
      shiftKey,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true
      },
    }
    const handlers = Array.from(this.listeners.get('keydown') ?? [])
    for (const handler of handlers) {
      handler(event as unknown as KeyboardEvent)
    }
    return event
  }
}

describe('useDialogA11y manager', () => {
  let doc: MockDocument
  let manager: ReturnType<typeof createDialogA11yManager>

  beforeEach(() => {
    doc = new MockDocument()
    manager = createDialogA11yManager(
      () => doc as unknown as Document,
      (d) => (d as unknown as MockDocument).getElementById('root') as unknown as HTMLElement,
    )
  })

  it('places initial focus on first focusable child, traps Tab and Shift+Tab, and restores focus on close', () => {
    const triggerBtn = new MockElement(doc, 'button', 'trigger')
    doc.root.appendChild(triggerBtn)
    triggerBtn.focus()
    assert.strictEqual(doc.activeElement, triggerBtn)

    const dialog = new MockElement(doc, 'div', 'dialog-1')
    dialog.setAttribute('tabindex', '-1')
    const firstBtn = new MockElement(doc, 'button', 'first')
    const middleInput = new MockElement(doc, 'input', 'middle')
    const lastBtn = new MockElement(doc, 'button', 'last')
    dialog.appendChild(firstBtn)
    dialog.appendChild(middleInput)
    dialog.appendChild(lastBtn)
    doc.body.appendChild(dialog)

    let closed = false
    const unregister = manager.register({
      id: 'dialog-1',
      container: dialog as unknown as HTMLElement,
      previousFocus: triggerBtn as unknown as HTMLElement,
      getDismissible: () => true,
      getOnClose: () => {
        closed = true
      },
    })

    // Initial focus moves to first focusable child
    assert.strictEqual(doc.activeElement, firstBtn)

    // #root is marked inert and aria-hidden="true"
    assert.strictEqual(doc.root.inert, true)
    assert.strictEqual(doc.root.getAttribute('inert'), '')
    assert.strictEqual(doc.root.getAttribute('aria-hidden'), 'true')

    // Shift+Tab from first wraps to last
    const shiftTabEvent = doc.dispatchKeyDown('Tab', true)
    assert.strictEqual(shiftTabEvent.defaultPrevented, true)
    assert.strictEqual(doc.activeElement, lastBtn)

    // Tab from last wraps to first
    const tabEvent = doc.dispatchKeyDown('Tab', false)
    assert.strictEqual(tabEvent.defaultPrevented, true)
    assert.strictEqual(doc.activeElement, firstBtn)

    // Tab from middle does not prevent default (lets browser advance natively)
    middleInput.focus()
    const midTabEvent = doc.dispatchKeyDown('Tab', false)
    assert.strictEqual(midTabEvent.defaultPrevented, false)

    // Escape closes dialog
    const escEvent = doc.dispatchKeyDown('Escape')
    assert.strictEqual(escEvent.defaultPrevented, true)
    assert.strictEqual(closed, true)

    // Unregister clears inert BEFORE restoring focus to triggerBtn
    unregister()
    assert.strictEqual(doc.root.inert, false)
    assert.strictEqual(doc.root.getAttribute('inert'), null)
    assert.strictEqual(doc.root.getAttribute('aria-hidden'), null)
    assert.strictEqual(doc.activeElement, triggerBtn)
  })

  it('handles nested dialogs: Escape closes only topmost and restores focus to parent modal trigger', () => {
    const appSettingsTrigger = new MockElement(doc, 'button', 'open-settings')
    doc.root.appendChild(appSettingsTrigger)
    appSettingsTrigger.focus()

    // Outer modal: SettingsModal
    const settingsDialog = new MockElement(doc, 'section', 'settings-modal')
    settingsDialog.setAttribute('tabindex', '-1')
    const closeSettingsBtn = new MockElement(doc, 'button', 'close-settings')
    const importTriggerBtn = new MockElement(doc, 'button', 'import-backup')
    settingsDialog.appendChild(closeSettingsBtn)
    settingsDialog.appendChild(importTriggerBtn)
    doc.body.appendChild(settingsDialog)

    let settingsClosed = false
    const unregisterSettings = manager.register({
      id: 'settings',
      container: settingsDialog as unknown as HTMLElement,
      previousFocus: appSettingsTrigger as unknown as HTMLElement,
      getDismissible: () => true,
      getOnClose: () => {
        settingsClosed = true
      },
    })

    // User focuses the import trigger inside SettingsModal and opens RestoreConfirmModal
    importTriggerBtn.focus()
    assert.strictEqual(doc.activeElement, importTriggerBtn)

    const restoreDialog = new MockElement(doc, 'section', 'restore-modal')
    restoreDialog.setAttribute('tabindex', '-1')
    const cancelRestoreBtn = new MockElement(doc, 'button', 'cancel-restore')
    const confirmRestoreBtn = new MockElement(doc, 'button', 'confirm-restore')
    restoreDialog.appendChild(cancelRestoreBtn)
    restoreDialog.appendChild(confirmRestoreBtn)
    doc.body.appendChild(restoreDialog)

    let restoreClosed = false
    const unregisterRestore = manager.register({
      id: 'restore',
      container: restoreDialog as unknown as HTMLElement,
      previousFocus: importTriggerBtn as unknown as HTMLElement,
      getDismissible: () => true,
      getOnClose: () => {
        restoreClosed = true
      },
    })

    assert.strictEqual(manager.isTopDialog('restore'), true)
    assert.strictEqual(manager.isTopDialog('settings'), false)
    assert.strictEqual(doc.activeElement, cancelRestoreBtn)
    // Underlying SettingsModal is inert while RestoreConfirmModal is on top
    assert.strictEqual(settingsDialog.inert, true)
    assert.strictEqual(settingsDialog.getAttribute('aria-hidden'), 'true')

    // Escape closes ONLY RestoreConfirmModal, leaving SettingsModal open
    doc.dispatchKeyDown('Escape')
    assert.strictEqual(restoreClosed, true)
    assert.strictEqual(settingsClosed, false)

    // Unmounting RestoreConfirmModal un-inerts SettingsModal and restores focus to importTriggerBtn
    unregisterRestore()
    assert.strictEqual(settingsDialog.inert, false)
    assert.strictEqual(settingsDialog.getAttribute('aria-hidden'), null)
    assert.strictEqual(doc.root.inert, true)
    assert.strictEqual(doc.activeElement, importTriggerBtn)

    // Pressing Escape again now closes SettingsModal and restores focus to appSettingsTrigger
    doc.dispatchKeyDown('Escape')
    assert.strictEqual(settingsClosed, true)
    unregisterSettings()
    assert.strictEqual(doc.root.inert, false)
    assert.strictEqual(doc.activeElement, appSettingsTrigger)
  })

  it('blocks Escape dismissal while dismissible is false (savingProfile / isRestoring) and keeps Tab trapped', () => {
    const triggerBtn = new MockElement(doc, 'button', 'edit-profile')
    doc.root.appendChild(triggerBtn)
    triggerBtn.focus()

    const dialog = new MockElement(doc, 'div', 'edit-profile-modal')
    dialog.setAttribute('tabindex', '-1')
    const saveBtn = new MockElement(doc, 'button', 'save-btn')
    dialog.appendChild(saveBtn)
    doc.body.appendChild(dialog)

    let dismissible = false
    let closed = false
    const unregister = manager.register({
      id: 'edit-profile',
      container: dialog as unknown as HTMLElement,
      previousFocus: triggerBtn as unknown as HTMLElement,
      getDismissible: () => dismissible,
      getOnClose: () => {
        closed = true
      },
    })

    // Simulate all controls disabled during async save/restore
    saveBtn.disabled = true
    doc.activeElement = doc.body

    // Escape is blocked
    const escLocked = doc.dispatchKeyDown('Escape')
    assert.strictEqual(escLocked.defaultPrevented, true)
    assert.strictEqual(closed, false)

    // Tab stays trapped on the dialog container (never leaks to background)
    const tabLocked = doc.dispatchKeyDown('Tab', false)
    assert.strictEqual(tabLocked.defaultPrevented, true)
    assert.strictEqual(doc.activeElement, dialog)

    // Once operation completes, dismissible becomes true and Escape works
    dismissible = true
    saveBtn.disabled = false
    doc.dispatchKeyDown('Escape')
    assert.strictEqual(closed, true)

    unregister()
    assert.strictEqual(doc.activeElement, triggerBtn)
  })

  it('respects autoFocus when a descendant inside the dialog already holds focus on open', () => {
    const dialog = new MockElement(doc, 'section', 'auth-modal')
    dialog.setAttribute('tabindex', '-1')
    const closeBtn = new MockElement(doc, 'button', 'close')
    const emailInput = new MockElement(doc, 'input', 'email')
    dialog.appendChild(closeBtn)
    dialog.appendChild(emailInput)
    doc.body.appendChild(dialog)

    // Simulate React autoFocus focusing emailInput before useEffect runs
    emailInput.focus()

    const unregister = manager.register({
      id: 'auth',
      container: dialog as unknown as HTMLElement,
      previousFocus: null,
      getDismissible: () => true,
      getOnClose: () => {},
    })

    assert.strictEqual(doc.activeElement, emailInput)
    unregister()
  })
})

describe('Modal accessibility integration audit', () => {
  const repoRoot = resolve(import.meta.dirname, '..')

  it('Overlays.tsx integrates useDialogA11y across BottomSheet, Dialog, and ModalContainer with aria-labelledby', () => {
    const src = readFileSync(resolve(repoRoot, 'src/components/ui/Overlays.tsx'), 'utf8')
    assert.match(src, /useDialogA11y/)
    assert.match(src, /export function ModalContainer/)
    assert.match(src, /export function BottomSheet/)
    assert.match(src, /export function Dialog/)
    assert.match(src, /aria-labelledby=\{titleId\}/)
    assert.match(src, /createPortal/)
  })

  it('all six standalone feature modals migrate to ModalContainer with accessible naming', () => {
    const files = [
      'src/components/modals/AuthModal.tsx',
      'src/components/modals/SettingsModal.tsx',
      'src/components/modals/LiveShareModal.tsx',
      'src/components/scoring/ShotTrackerModal.tsx',
      'src/components/modals/RestoreConfirmModal.tsx',
      'src/screens/ProfileScreen.tsx',
    ]
    for (const file of files) {
      const src = readFileSync(resolve(repoRoot, file), 'utf8')
      assert.match(src, /ModalContainer/, `${file} should use ModalContainer`)
      assert.match(src, /ariaLabelledBy=/, `${file} should bind ariaLabelledBy to a visible heading`)
    }
  })

  it('OnboardingOverlay wires useDialogA11y directly while preserving dialog role and aria-label', () => {
    const src = readFileSync(resolve(repoRoot, 'src/components/common/OnboardingOverlay.tsx'), 'utf8')
    assert.match(src, /useDialogA11y/)
    assert.match(src, /role="dialog"/)
    assert.match(src, /aria-modal="true"/)
    assert.match(src, /aria-label="Welcome to ScoreMate"/)
    assert.match(src, /createPortal/)
  })
})
