/** Compatibility exports: the Cognito SRP session is owned by lib/auth.ts. */
export {
  AuthenticationError,
  signIn,
  signUp,
  confirmSignUp,
  resendConfirmationCode,
  initializeAuth,
  signOut,
  getIdToken,
  getAccessToken,
  refreshAccessToken,
  refreshIdToken,
} from "@/lib/auth"
