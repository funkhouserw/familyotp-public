/** Web / Storybook no-op for `usePreventScreenCapture`. */
export function usePreventScreenCapture(_active: boolean): void {
  // Browsers cannot block OS screenshots; UI displays a calm reminder banner instead.
}
