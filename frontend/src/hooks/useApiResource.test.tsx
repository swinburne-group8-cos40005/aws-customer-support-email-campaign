import { act, renderHook, waitFor } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { ApiError } from "@/lib/api"
import { useApiResource } from "@/hooks/useApiResource"

describe("useApiResource", () => {
  it("loads data and clears the loading flag", async () => {
    const load = vi.fn(async () => ({ value: 42 }))

    const { result } = renderHook(() => useApiResource(load))

    expect(result.current.loading).toBe(true)
    expect(result.current.data).toBeNull()

    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.data).toEqual({ value: 42 })
    expect(result.current.error).toBeNull()
    expect(load).toHaveBeenCalledTimes(1)
  })

  it("stays idle when disabled", () => {
    const load = vi.fn(async () => "data")

    const { result } = renderHook(() => useApiResource(load, false))

    expect(result.current.loading).toBe(false)
    expect(result.current.data).toBeNull()
    expect(result.current.error).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })

  it("keeps ApiError instances from the loader", async () => {
    const apiError = new ApiError("Denied", "FORBIDDEN", 403)
    const load = vi.fn(async () => {
      throw apiError
    })

    const { result } = renderHook(() => useApiResource(load))

    await waitFor(() => expect(result.current.error).toBe(apiError))
    expect(result.current.loading).toBe(false)
    expect(result.current.data).toBeNull()
  })

  it("wraps unknown errors with a stable UNKNOWN code and message", async () => {
    const load = vi.fn(async () => {
      throw new Error("boom")
    })

    const { result } = renderHook(() => useApiResource(load))

    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error).toMatchObject({
      name: "ApiError",
      code: "UNKNOWN",
      status: 0,
      message: "boom",
    })
  })

  it("uses a fallback message for non-Error rejections", async () => {
    const load = vi.fn(async () => {
      throw "bad"
    })

    const { result } = renderHook(() => useApiResource(load))

    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.error?.message).toBe(
      "Something went wrong while loading the data.",
    )
  })

  it("reloads when reload() is called", async () => {
    const load = vi
      .fn<(signal: AbortSignal) => Promise<number>>()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(2)

    const { result } = renderHook(() => useApiResource(load))

    await waitFor(() => expect(result.current.data).toBe(1))

    act(() => result.current.reload())

    await waitFor(() => expect(result.current.data).toBe(2))
    expect(load).toHaveBeenCalledTimes(2)
  })

  it("aborts the in-flight request when the component unmounts", async () => {
    let receivedSignal: AbortSignal | undefined
    const load = vi.fn((signal: AbortSignal) => {
      receivedSignal = signal
      return new Promise<string>(() => {})
    })

    const { unmount } = renderHook(() => useApiResource(load))

    await waitFor(() => expect(receivedSignal).toBeDefined())
    expect(receivedSignal?.aborted).toBe(false)

    unmount()

    expect(receivedSignal?.aborted).toBe(true)
  })
})
