export type V2Route =
  | { name: "welcome"; initialStep?: number }
  | { name: "home" }
  | { name: "person"; personId: string }
  | { name: "group"; groupId: string }
  | { name: "new-group" }
  | { name: "edit-group"; groupId: string }
  | { name: "join-group"; initialRaw?: string }
  | { name: "add"; initialTab?: "mine" | "scan"; replacePersonId?: string; replaceName?: string }
  | { name: "check"; personId: string }
  | { name: "who-called"; personId: string }
  | { name: "my-codes" }
  | { name: "my-code"; personId: string; back?: V2Route }
  | { name: "lost-confirm"; personId: string }
  | { name: "lost-blocked"; personId: string }
  | { name: "lost-sure"; personId: string }
  | { name: "child" }
  | { name: "settings" }
  | { name: "set-pin"; after: V2Route; back: V2Route; enableChildModeAfter?: boolean }
  | { name: "pin-gate"; next: V2Route; back: V2Route }
  | { name: "messages"; personId?: string; groupId?: string }
  | { name: "backup"; personId: string }
  | { name: "move-old" }
  | { name: "move-new" }
  | { name: "practice" }
  | { name: "how-it-works" }
  | { name: "clock"; back?: V2Route }
  | { name: "kid-safety" }
  | { name: "privacy"; back?: V2Route }
  | { name: "terms"; back?: V2Route };
