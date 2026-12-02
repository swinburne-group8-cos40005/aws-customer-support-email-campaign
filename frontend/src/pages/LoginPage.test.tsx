import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"
import { LoginPage } from "@/pages/LoginPage"

const strongPassword = "StrongPass123!"

function renderLogin(overrides: Partial<Parameters<typeof LoginPage>[0]> = {}) {
  const props = {
    darkMode: false,
    error: "",
    onSignIn: vi.fn(async () => {}),
    onSignUp: vi.fn(async () => false),
    onConfirmSignUp: vi.fn(async () => {}),
    onResendConfirmationCode: vi.fn(async () => {}),
    onToggleTheme: vi.fn(),
    ...overrides,
  }

  render(<LoginPage {...props} />)
  return props
}

async function goToRegister(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Create an account" }))
  expect(
    screen.getByRole("heading", { name: "Create your account" }),
  ).toBeInTheDocument()
}

describe("LoginPage sign in", () => {
  it("submits trimmed credentials", async () => {
    const user = userEvent.setup()
    const { onSignIn } = renderLogin()

    await user.type(screen.getByLabelText("Email address"), "  qa@example.com ")
    await user.type(screen.getByLabelText("Password"), "Secret123!")
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    await waitFor(() =>
      expect(onSignIn).toHaveBeenCalledWith("qa@example.com", "Secret123!"),
    )
  })

  it("shows a sign-in rejection as an alert", async () => {
    const user = userEvent.setup()
    renderLogin({
      onSignIn: vi.fn(async () => {
        throw new Error("Incorrect username or password.")
      }),
    })

    await user.type(screen.getByLabelText("Email address"), "qa@example.com")
    await user.type(screen.getByLabelText("Password"), "wrong")
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Incorrect username or password.",
      ),
    )
  })

  it("renders the session error passed by the app and can toggle the theme", async () => {
    const user = userEvent.setup()
    const { onToggleTheme } = renderLogin({ error: "Session expired." })

    expect(screen.getByRole("alert")).toHaveTextContent("Session expired.")
    await user.click(
      screen.getByRole("button", { name: /switch to (light|dark)/i }),
    )
    expect(onToggleTheme).toHaveBeenCalledTimes(1)
  })

  it("disables the form while signing in", async () => {
    const user = userEvent.setup()
    let resolveSignIn: (() => void) | undefined
    renderLogin({
      onSignIn: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveSignIn = resolve
          }),
      ),
    })

    await user.type(screen.getByLabelText("Email address"), "qa@example.com")
    await user.type(screen.getByLabelText("Password"), "Secret123!")
    await user.click(screen.getByRole("button", { name: "Sign in" }))

    expect(screen.getByRole("button", { name: "Signing in..." })).toBeDisabled()
    resolveSignIn?.()
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled(),
    )
  })
})

describe("LoginPage registration", () => {
  it("rejects weak passwords before calling sign-up", async () => {
    const user = userEvent.setup()
    const { onSignUp } = renderLogin()
    await goToRegister(user)

    await user.type(screen.getByLabelText("Email address"), "qa@example.com")
    await user.type(screen.getByLabelText("Password"), "weak")
    await user.type(screen.getByLabelText("Confirm password"), "weak")
    await user.click(screen.getByRole("button", { name: "Create account" }))

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Use at least 12 characters",
    )
    expect(onSignUp).not.toHaveBeenCalled()
  })

  it("rejects mismatched passwords", async () => {
    const user = userEvent.setup()
    const { onSignUp } = renderLogin()
    await goToRegister(user)

    await user.type(screen.getByLabelText("Email address"), "qa@example.com")
    await user.type(screen.getByLabelText("Password"), strongPassword)
    await user.type(screen.getByLabelText("Confirm password"), "Different123!")
    await user.click(screen.getByRole("button", { name: "Create account" }))

    expect(screen.getByRole("alert")).toHaveTextContent(
      "The passwords do not match.",
    )
    expect(onSignUp).not.toHaveBeenCalled()
  })

  it("moves to the confirmation step after sign-up", async () => {
    const user = userEvent.setup()
    const { onSignUp } = renderLogin()
    await goToRegister(user)

    await user.type(screen.getByLabelText("Email address"), " qa@example.com ")
    await user.type(screen.getByLabelText("Password"), strongPassword)
    await user.type(screen.getByLabelText("Confirm password"), strongPassword)
    await user.click(screen.getByRole("button", { name: "Create account" }))

    await waitFor(() =>
      expect(onSignUp).toHaveBeenCalledWith("qa@example.com", strongPassword),
    )
    expect(
      screen.getByRole("heading", { name: "Check your email" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent(
      "We sent a verification code to qa@example.com.",
    )
  })

  it("signs in immediately when Cognito reports an already-confirmed user", async () => {
    const user = userEvent.setup()
    const { onSignUp, onSignIn } = renderLogin({
      onSignUp: vi.fn(async () => true),
    })
    await goToRegister(user)

    await user.type(screen.getByLabelText("Email address"), "qa@example.com")
    await user.type(screen.getByLabelText("Password"), strongPassword)
    await user.type(screen.getByLabelText("Confirm password"), strongPassword)
    await user.click(screen.getByRole("button", { name: "Create account" }))

    await waitFor(() =>
      expect(onSignIn).toHaveBeenCalledWith("qa@example.com", strongPassword),
    )
    expect(onSignUp).toHaveBeenCalledTimes(1)
    expect(screen.getByRole("status")).toHaveTextContent(
      "Your account is ready. Signing you in...",
    )
  })

  it("shows sign-up failures and can switch back to sign in", async () => {
    const user = userEvent.setup()
    renderLogin({
      onSignUp: vi.fn(async () => {
        throw new Error("Email already registered.")
      }),
    })
    await goToRegister(user)

    await user.type(screen.getByLabelText("Email address"), "qa@example.com")
    await user.type(screen.getByLabelText("Password"), strongPassword)
    await user.type(screen.getByLabelText("Confirm password"), strongPassword)
    await user.click(screen.getByRole("button", { name: "Create account" }))

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Email already registered.",
      ),
    )

    await user.click(screen.getByRole("button", { name: "Sign in" }))
    expect(
      screen.getByRole("heading", { name: "Welcome back!" }),
    ).toBeInTheDocument()
  })
})

describe("LoginPage confirmation", () => {
  async function startConfirmation(
    overrides: Partial<Parameters<typeof LoginPage>[0]> = {},
  ) {
    const user = userEvent.setup()
    const props = renderLogin(overrides)
    await goToRegister(user)
    await user.type(screen.getByLabelText("Email address"), "qa@example.com")
    await user.type(screen.getByLabelText("Password"), strongPassword)
    await user.type(screen.getByLabelText("Confirm password"), strongPassword)
    await user.click(screen.getByRole("button", { name: "Create account" }))
    await screen.findByRole("heading", { name: "Check your email" })
    return { user, props }
  }

  it("confirms the code and returns to sign in", async () => {
    const { user, props } = await startConfirmation()

    await user.type(screen.getByLabelText("Verification code"), " 123456 ")
    await user.click(screen.getByRole("button", { name: "Verify email" }))

    await waitFor(() =>
      expect(props.onConfirmSignUp).toHaveBeenCalledWith(
        "qa@example.com",
        "123456",
      ),
    )
    expect(
      screen.getByRole("heading", { name: "Welcome back!" }),
    ).toBeInTheDocument()
    expect(screen.getByRole("status")).toHaveTextContent(
      "Email confirmed. Sign in to continue.",
    )
  })

  it("shows confirmation failures", async () => {
    const { user } = await startConfirmation({
      onConfirmSignUp: vi.fn(async () => {
        throw new Error("Invalid code.")
      }),
    })

    await user.type(screen.getByLabelText("Verification code"), "999999")
    await user.click(screen.getByRole("button", { name: "Verify email" }))

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Invalid code."),
    )
  })

  it("resends a verification code from the confirmation step", async () => {
    const { user, props } = await startConfirmation()

    await user.click(
      screen.getByRole("button", { name: "Resend verification code" }),
    )

    await waitFor(() =>
      expect(props.onResendConfirmationCode).toHaveBeenCalledWith(
        "qa@example.com",
      ),
    )
    expect(screen.getByRole("status")).toHaveTextContent(
      "A new verification code was sent to qa@example.com.",
    )
  })

  it("shows resend failures on the confirmation step", async () => {
    const { user } = await startConfirmation({
      onResendConfirmationCode: vi.fn(async () => {
        throw new Error("Could not resend.")
      }),
    })

    await user.click(
      screen.getByRole("button", { name: "Resend verification code" }),
    )

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Could not resend."),
    )
  })
})

describe("LoginPage resend from sign-in", () => {
  it("requires an email first", async () => {
    const user = userEvent.setup()
    const { onResendConfirmationCode } = renderLogin()

    await user.click(
      screen.getByRole("button", { name: "Resend email verification code" }),
    )

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter your email address first.",
    )
    expect(onResendConfirmationCode).not.toHaveBeenCalled()
  })

  it("requests a code and moves to the confirmation step", async () => {
    const user = userEvent.setup()
    const { onResendConfirmationCode } = renderLogin()

    await user.type(screen.getByLabelText("Email address"), "qa@example.com")
    await user.click(
      screen.getByRole("button", { name: "Resend email verification code" }),
    )

    await waitFor(() =>
      expect(onResendConfirmationCode).toHaveBeenCalledWith("qa@example.com"),
    )
    expect(
      screen.getByRole("heading", { name: "Check your email" }),
    ).toBeInTheDocument()
  })
})
