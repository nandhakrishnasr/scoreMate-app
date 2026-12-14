import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const ROOT_DIR = path.resolve(import.meta.dirname, '..')

describe('Native Google Auth Options Audit', () => {
  it('1. authService.ts explicitly passes useCredentialManager: false for native signInWithGoogle', () => {
    const authSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'services', 'authService.ts'), 'utf8')
    
    // Ensure signInWithGoogle has skipNativeAuth: true AND useCredentialManager: false
    const signInMatch = authSrc.match(/signInWithGoogle\(\)[\s\S]*?FirebaseAuthentication\.signInWithGoogle\(\{([\s\S]*?)\}\)/)
    assert.ok(signInMatch, 'signInWithGoogle must invoke FirebaseAuthentication.signInWithGoogle')
    assert.match(signInMatch[1], /skipNativeAuth:\s*true/)
    assert.match(signInMatch[1], /useCredentialManager:\s*false/)
  })

  it('3. authService.ts explicitly passes useCredentialManager: false for native linkGuestWithGoogle', () => {
    const authSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'services', 'authService.ts'), 'utf8')
    
    const linkMatch = authSrc.match(/linkGuestWithGoogle\(\)[\s\S]*?FirebaseAuthentication\.signInWithGoogle\(\{([\s\S]*?)\}\)/)
    assert.ok(linkMatch, 'linkGuestWithGoogle must invoke FirebaseAuthentication.signInWithGoogle on native')
    assert.match(linkMatch[1], /skipNativeAuth:\s*true/)
    assert.match(linkMatch[1], /useCredentialManager:\s*false/)
  })

  it('3. existing web/PWA fallback in authService retains signInWithPopup', () => {
    const authSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'services', 'authService.ts'), 'utf8')
    assert.match(authSrc, /signInWithPopup\(firebaseAuth,\s*provider\)/)
  })
})
