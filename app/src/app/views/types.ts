import type { LivePresetId } from "../../core/otp";
import type { ScopeMeta } from "../../state/store";

export type AppRoute =
  | { name: "onboarding" }
  | { name: "home"; /** Open on "Who are you calling?" */ at?: "mine" }
  | { name: "add-menu" }
  | { name: "pick-member"; scopeId: string }
  | { name: "check"; scopeId: string; speakerId: string }
  | { name: "outcome"; matched: boolean; /** They have already hung up, so open on "Now call them" */ hungUp?: boolean; scopeId: string; speakerId: string }
  | { name: "my-code"; scopeId: string; back?: AppRoute }
  | { name: "scope-settings"; scopeId: string }
  | { name: "create" }
  | { name: "invite-slot"; scopeId: string }
  | { name: "show-qr"; scopeId: string; qr: string; label?: string }
  | { name: "update-qr"; scopeId: string }
  | { name: "apply-update-qr"; scopeId: string }
  | { name: "join-qr"; back?: AppRoute }
  | {
      name: "remote-swap";
      /** A pair still waiting for its other phone. It is removed once this swap is saved. */
      replaces?: string;
      prefill?: {
        myName?: string;
        peerName?: string;
        myPresetId?: LivePresetId;
        theirPresetId?: LivePresetId;
        periodSeconds?: 30 | 60 | 120 | 300;
      };
    }
  | { name: "move-phone" }
  | { name: "receive-move" }
  | { name: "messages" }
  | { name: "backup"; scopeId: string; speakerId: string; back?: AppRoute }
  | { name: "settings" }
  | { name: "set-pin"; after?: AppRoute; back?: AppRoute }
  | { name: "pin-gate"; next: AppRoute }
  | { name: "folders"; back?: AppRoute }
  | { name: "privacy"; back?: AppRoute }
  | { name: "practice-drill" }
  | { name: "kid-safety" };

/** Optional Storybook-only bridge for passing QR payloads between two side-by-side phones. */
export interface StorybookBridge {
  onEmitQr?: (qr: string) => void;
  incomingQr?: string;
  onEmitMoveParts?: (parts: string[]) => void;
  incomingMoveParts?: string[];
  onEmitConfirmCode?: (code: string) => void;
}

/** Complete list of all 8 approved live presets in plain everyday English. */
export const ALL_LIVE_PRESET_CHIPS: ReadonlyArray<{ id: LivePresetId; label: string }> = [
  { id: "cs_kid_3@v1", label: "3 simple colors + shapes" },
  { id: "cs_std_3@v1", label: "3 colors + shapes" },
  { id: "s_only_5@v1", label: "5 shapes only" },
  { id: "c_only_5@v1", label: "5 colors only" },
  { id: "n_4@v1", label: "4 digits" },
  { id: "n_6@v1", label: "6 digits" },
  { id: "w_2@v1", label: "2 words" },
  { id: "w_3@v1", label: "3 words" }
];

export function getScopeDisplayTitle(scope: ScopeMeta): string {
  if (scope.localName?.trim()) return scope.localName.trim();
  if (scope.kind === "pair") {
    const other = scope.members.find((m) => m.memberId !== scope.myMemberId);
    if (other?.name?.trim()) return other.name.trim();
  }
  return scope.sharedName;
}
