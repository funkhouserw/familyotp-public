// Web Storybook shims for native Expo modules so Vite never loads expo-modules-core TS declarations.
import React from "react";

export function useCameraPermissions() {
  return [{ granted: false, canAskAgain: true }, async () => ({ granted: false, canAskAgain: true })];
}

export function CameraView() {
  return null;
}

export async function scanFromURLAsync() {
  return [];
}

export async function setStringAsync(text) {
  try {
    await globalThis.navigator?.clipboard?.writeText?.(String(text));
  } catch {
    // Ignore clipboard permission errors in headless/preview browsers
  }
}

export async function getStringAsync() {
  return "";
}

export async function launchImageLibraryAsync() {
  return { canceled: true, assets: [] };
}

export async function preventScreenCaptureAsync() {}
export async function allowScreenCaptureAsync() {}
export async function enableAppSwitcherProtectionAsync() {}
export async function disableAppSwitcherProtectionAsync() {}

export const SecurityLevel = {
  NONE: 0,
  SECRET: 1,
  BIOMETRIC_WEAK: 2,
  BIOMETRIC_STRONG: 3
};

export async function getEnrolledLevelAsync() {
  return SecurityLevel.BIOMETRIC_STRONG;
}

export async function authenticateAsync() {
  return { success: true };
}

export const ImpactFeedbackStyle = { Light: "light", Medium: "medium", Heavy: "heavy" };
export const NotificationFeedbackType = { Success: "success", Warning: "warning", Error: "error" };
export async function impactAsync() {}
export async function notificationAsync() {}

export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 0;
export async function getItemAsync() {
  return null;
}
export async function setItemAsync() {}
export async function deleteItemAsync() {}

export async function openDatabaseAsync() {
  return {
    execAsync: async () => {},
    runAsync: async () => {},
    getFirstAsync: async () => null
  };
}

export async function deleteAsync() {}
export async function isAvailableAsync() {
  return false;
}
export async function shareAsync() {}

export default {
  useCameraPermissions,
  CameraView,
  scanFromURLAsync,
  setStringAsync,
  getStringAsync,
  launchImageLibraryAsync,
  preventScreenCaptureAsync,
  allowScreenCaptureAsync,
  enableAppSwitcherProtectionAsync,
  disableAppSwitcherProtectionAsync,
  SecurityLevel,
  getEnrolledLevelAsync,
  authenticateAsync,
  ImpactFeedbackStyle,
  NotificationFeedbackType,
  impactAsync,
  notificationAsync,
  WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  getItemAsync,
  setItemAsync,
  deleteItemAsync,
  openDatabaseAsync,
  deleteAsync,
  isAvailableAsync,
  shareAsync
};
