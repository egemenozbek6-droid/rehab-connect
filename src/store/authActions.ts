import { clearDrafts } from '../lib/useDraft'
import { toLoginEmail } from '../lib/phoneLogin'
import { supabase } from '../lib/supabase'
import type { ActionContext, Store } from './types'

export function createAuthActions(
  ctx: ActionContext,
): Pick<Store, 'login' | 'logout' | 'changePassword' | 'adminSetPassword'> {
  const { users, latest, loadAll, setMeId, log, requireMe } = ctx

  return {
    login: async (email, password, mfaCode) => {
      const { data, error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(email), password })
      if (error?.code === 'user_banned' || /banned/i.test(error?.message ?? '')) throw new Error('Hesabınız kapatılmış. Lütfen yöneticiyle görüşün.')
      if (error || !data.user) throw new Error('E-posta veya şifre hatalı.')
      // İki adımlı doğrulama kuruluysa kod olmadan veri yüklenmez.
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        if (!mfaCode) {
          await supabase.auth.signOut()
          throw Object.assign(new Error('Doğrulama kodunu girin.'), { mfaRequired: true })
        }
        const { data: list } = await supabase.auth.mfa.listFactors()
        const factor = list?.totp?.[0]
        const { error: vErr } = factor ? await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: mfaCode.trim() }) : { error: new Error('x') }
        if (vErr) {
          await supabase.auth.signOut()
          throw Object.assign(new Error('Doğrulama kodu hatalı.'), { mfaRequired: true })
        }
      }
      const all = await loadAll()
      const user = all.find(u => u.id === data.user.id && !u.archived)
      if (!user) {
        await supabase.auth.signOut()
        throw new Error('Hesabınız kapatılmış ya da henüz kurumda tanımlanmamış. Lütfen yöneticiyle görüşün.')
      }
      setMeId(user.id)
      await log('giris', 'Giriş yapıldı', user.email, user)
    },

    logout: async () => {
      const current = latest.current.me
      if (current) await log('giris', 'Çıkış yapıldı', current.email, current).catch(() => undefined)
      await supabase.auth.signOut()
      clearDrafts()
      setMeId(null)
      window.location.reload() // bellekteki tüm veriyi temizler
    },

    changePassword: async (current, next) => {
      const user = requireMe()
      if (next.length < 6) throw new Error('Yeni şifre en az 6 karakter olmalı.')
      if (next === current) throw new Error('Yeni şifre eskisiyle aynı olamaz.')
      const { error: verify } = await supabase.auth.signInWithPassword({ email: user.email, password: current })
      if (verify) throw new Error('Mevcut şifre hatalı.')
      const { error } = await supabase.auth.updateUser({ password: next })
      if (error) throw new Error(`Şifre değiştirilemedi: ${error.message}`)
      await log('giris', 'Şifre değiştirildi', user.email)
    },

    // Başka birinin şifresini değiştirmek sunucu yetkisi ister: supabase/migrations/002_admin_set_password.sql ile kurulan fonksiyon (yalnızca yönetici çağırabilir).
    adminSetPassword: async (userId, password) => {
      const user = requireMe()
      if (user.role !== 'admin') throw new Error('Şifre sıfırlama için yönetici yetkisi gerekir.')
      if (password.length < 6) throw new Error('Şifre en az 6 karakter olmalı.')
      const target = users.find(u => u.id === userId)
      if (!target) throw new Error('Kullanıcı bulunamadı.')
      const { error } = await supabase.rpc('admin_set_password', { target: userId, new_password: password })
      if (error) {
        if (/could not find the function|does not exist|schema cache/i.test(error.message)) {
          throw new Error("Şifre sıfırlama henüz kurulmamış. 'supabase/migrations/002_admin_set_password.sql' dosyasını Supabase → SQL Editor'de bir kez çalıştırın.")
        }
        throw new Error(error.message)
      }
      await log('yonetim', 'Şifre sıfırlandı', `${target.name} (${target.email})`)
    },

  }
}
