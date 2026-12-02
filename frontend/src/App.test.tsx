import { act, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

const authMocks = vi.hoisted(() => ({
  initializeAuth: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  signUp: vi.fn(),
  confirmSignUp: vi.fn(),
  resendConfirmationCode: vi.fn(),
  subscribeAuthExpired: vi.fn(),
}))

vi.mock("@/lib/auth", () => authMocks)

vi.mock("@/Workspace", () => ({
  Workspace: ({ onLogout }: { onLogout: () => void }) => (
    <div>
      <p>Workspace ready</p>
      <button onClick={onLogout} type="button">
        Sign out
      </button>
    </div>
  ),
}))

async function renderApp() {
  const { default: App } = await import("@/App")
  return render(<App />)
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  authMocks.initializeAuth.mockResolvedValue(false)
  authMocks.signIn.mockResolvedValue(undefined)
  authMocks.signUp.mockResolvedValue(false)
  authMocks.confirmSignUp.mockResolvedValue(undefined)
  authMocks.resendConfirmationCode.mockResolvedValue(undefined)
  authMocks.subscribeAuthExpired.mockReturnValue(() => {})
})

describe("App authentication shell", () => {
  it("shows the checking state, then the sign-in page", async () => {
    let resolveInit: ((value: boolean) => void) | undefined
    authMocks.initializeAuth.mockReturnValue(
      new Promise<boolean>((resolve) => {
        resolveInit = resolve
      }),
    )

    await renderApp()
    expect(screen.getByText("Checking sign-in...")).toBeInTheDocument()

    await act(async () => resolveInit?.(false))

    expect(
      screen.getByRole("heading", { name: "Welcome back!" }),
    ).toBeInTheDocument()
  })

  it("renders the workspace when a session already exists", async () => {
    authMocks.initializeAuth.mockResolvedValue(true)

    await renderApp()

    expect(await screen.findByText("Workspace ready")).toBeInTheDocument()
  })

  it("reports initialization failures and falls back to sign in", async () => {
    authMocks.initializeAuth.mockRejectedValue(
      new Error("Cognito unavailable."),
    )

    await renderApp()

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Cognito unavailable.",
    )
    expect(
      screen.getByRole("heading", { name: "Welcome back!" }),
    ).toBeInTheDocument()
  })

  it("uses a fallback message for a non-Error initialization failure", async () => {
    authMocks.initializeAuth.mockRejectedValue("offline")

    await renderApp()

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sign-in failed.",
    )
  })

  it("signs in and mounts the workspace", async () => {
    const user = userEvent.setup()
    await renderApp()
    await screen.findByRole("heading", { name: "Welcome back!" })

    await user.type(screen.getByLabelText("Email address"), "qa@example.com")
    await user.type(screen.getByLabelText("Password"), "Secret123!")
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    expect(await screen.findByText("Workspace ready")).toBeInTheDocument()
    expect(authMocks.signIn).toHaveBeenCalledWith(
      "qa@example.com",
      "Secret123!",
    )
  })

  it("returns to sign in with a message when the session expires", async () => {
    authMocks.initializeAuth.mockResolvedValue(true)
    let onExpired: (() => void) | undefined
    authMocks.subscribeAuthExpired.mockImplementation(
      (listener: () => void) => {
        onExpired = listener
        return () => {}
      },
    )

    await renderApp()
    await screen.findByText("Workspace ready")

    expect(onExpired).toBeDefined()
    act(() => onExpired?.())

    expect(
      screen.getByRole("heading", { name: "Welcome back!" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Your session expired. Sign in again to continue.",
    )
  })

  it("signs out back to the login page", async () => {
    const user = userEvent.setup()
    authMocks.initializeAuth.mockResolvedValue(true)

    await renderApp()
    await screen.findByText("Workspace ready")
    await user.click(screen.getByRole("button", { name: "Sign out" }))

    expect(authMocks.signOut).toHaveBeenCalledTimes(1)
    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: "Welcome back!" }),
      ).toBeInTheDocument(),
    )
    expect(screen.queryByRole("alert")).not.toBeInTheDocument()
  })
})
