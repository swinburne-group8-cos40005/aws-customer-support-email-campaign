import { useCallback, useEffect, useState } from "react"
import { LoginPage } from "@/pages/LoginPage"
import { Workspace } from "@/Workspace"
import {
  confirmSignUp,
  initializeAuth,
  resendConfirmationCode,
  signIn,
  signOut,
  signUp,
  subscribeAuthExpired,
} from "@/lib/auth"

let authInitialization: Promise<boolean> | undefined

export default function App() {
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null)
  const [darkMode, setDarkMode] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    authInitialization ??= initializeAuth()
    let active = true

    authInitialization
      .then((authenticated) => {
        if (active) setLoggedIn(authenticated)
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(cause instanceof Error ? cause.message : "Sign-in failed.")
        setLoggedIn(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    return subscribeAuthExpired(() => {
      authInitialization = undefined
      setError("Your session expired. Sign in again to continue.")
      setLoggedIn(false)
    })
  }, [])

  const toggleTheme = () => setDarkMode((value) => !value)

  const handleLogout = useCallback(() => {
    signOut()
    authInitialization = undefined
    setError("")
    setLoggedIn(false)
  }, [])

  if (loggedIn === null) {
    return <main className="p-8 text-sm text-[#625E6B]">Checking sign-in...</main>
  }

  return loggedIn ? (
    <Workspace
      darkMode={darkMode}
      onLogout={handleLogout}
      onToggleTheme={toggleTheme}
    />
  ) : (
    <LoginPage
      darkMode={darkMode}
      error={error}
      onSignIn={async (email, password) => {
        setError("")
        await signIn(email, password)
        setLoggedIn(true)
      }}
      onSignUp={signUp}
      onConfirmSignUp={confirmSignUp}
      onResendConfirmationCode={resendConfirmationCode}
      onToggleTheme={toggleTheme}
    />
  )
}
