import path from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [react()],
  define: {
    global: "globalThis",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    env: {
      VITE_COGNITO_CLIENT_ID: "test-client-id",
      VITE_COGNITO_USER_POOL_ID: "ap-southeast-2_testpool",
      VITE_COGNITO_DOMAIN: "https://auth.test.example",
      VITE_API_BASE_URL: "https://api.test.example",
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "lcov"],
      include: [
        "src/utils/**/*.ts",
        "src/lib/api.ts",
        "src/hooks/useApiResource.ts",
        "src/components/customers/CustomerEditorModal.tsx",
        "src/components/audience/SegmentMembersModal.tsx",
        "src/pages/LoginPage.tsx",
        "src/App.tsx",
      ],
      exclude: ["src/**/*.test.{ts,tsx}"],
      thresholds: {
        statements: 80,
        branches: 70,
        functions: 80,
        lines: 80,
      },
    },
  },
})
