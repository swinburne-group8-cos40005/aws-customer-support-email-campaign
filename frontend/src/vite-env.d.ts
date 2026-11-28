/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Cognito user pool ID exported by csep-auth. */
  readonly VITE_COGNITO_USER_POOL_ID?: string
  /** Public Cognito app client ID. */
  readonly VITE_COGNITO_CLIENT_ID?: string
  /** Cognito domain used by the OAuth refresh-token endpoint. */
  readonly VITE_COGNITO_DOMAIN?: string
  /** Invoke URL of the HTTP API. */
  readonly VITE_API_BASE_URL?: string
  /** Optional Cognito ID token for local development only. */
  readonly VITE_DEV_ID_TOKEN?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
