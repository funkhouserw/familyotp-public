/**
 * Mandatory OS device authentication gate for secret-revealing actions
 * (showing invite/Move QRs, revealing backup phrases).
 *
 * Security rule:
 *   If the phone has NO passcode or biometric lock enrolled, block showing secrets
 *   and return "no-passcode". Joining and live checking still work normally.
 */

export type DeviceAuthResult = "authenticated" | "no-passcode" | "cancelled" | "error";

export async function requireDeviceAuth(
  reason: string,
  mockResult?: DeviceAuthResult
): Promise<DeviceAuthResult> {
  if (mockResult) return mockResult;
  try {
    const LocalAuth = await import("expo-local-authentication");
    const level = await LocalAuth.getEnrolledLevelAsync();
    // SecurityLevel.NONE === 0. SECRET (1) covers passcode/PIN/pattern-only phones!
    if (level === LocalAuth.SecurityLevel.NONE) return "no-passcode";
    const res = await LocalAuth.authenticateAsync({
      promptMessage: reason,
      fallbackLabel: "Use passcode",
      disableDeviceFallback: false
    });
    return res.success ? "authenticated" : "cancelled";
  } catch {
    return "error";
  }
}
