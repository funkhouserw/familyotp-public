import type { ColorShapeValue, PresetId } from "./palette";

export type ScopeKind = "group" | "pair";

export interface FolderItem {
  id: string;
  name: string;
  count: number;
}

export interface ScopeCardData {
  id: string;
  kind: ScopeKind;
  sharedName: string;
  localName?: string;
  displayLabel: string;
  personName?: string;
  avatarInitials: string;
  avatarBg: string;
  folderId: string | null;
  pinned: boolean;
  memberCount?: number;
  refreshSeconds: 30 | 60 | 120 | 300;
  presetId: PresetId;
  status: "ready" | "needs-repair" | "update-pending";
  lastNote?: string;
}

export const MOCK_FOLDERS: FolderItem[] = [
  { id: "family", name: "Family", count: 3 },
  { id: "friends", name: "Friends", count: 2 },
  { id: "work", name: "Work", count: 1 }
];

export const MOCK_SCOPES: ScopeCardData[] = [
  {
    id: "grp-smiths",
    kind: "group",
    sharedName: "Smiths",
    localName: "My People",
    displayLabel: "My People",
    avatarInitials: "SM",
    avatarBg: "#1D4ED8",
    folderId: "family",
    pinned: true,
    memberCount: 5,
    refreshSeconds: 60,
    presetId: "cs_std_3@v1",
    status: "ready",
    lastNote: "5 members • 60s refresh"
  },
  {
    id: "pair-maya",
    kind: "pair",
    sharedName: "Just us two",
    personName: "Maya (5)",
    displayLabel: "Maya",
    avatarInitials: "MY",
    avatarBg: "#008C68",
    folderId: "family",
    pinned: true,
    refreshSeconds: 120,
    presetId: "cs_kid_3@v1",
    status: "ready",
    lastNote: "Simple Colors & Shapes • 2m"
  },
  {
    id: "pair-sarah",
    kind: "pair",
    sharedName: "Just us two",
    personName: "Sarah",
    displayLabel: "Sarah",
    avatarInitials: "SR",
    avatarBg: "#C82828",
    folderId: "family",
    pinned: true,
    refreshSeconds: 60,
    presetId: "n_6@v1",
    status: "ready",
    lastNote: "6-digit numbers • 60s"
  },
  {
    id: "grp-bookclub",
    kind: "group",
    sharedName: "Book Club",
    displayLabel: "Friend Group 1 — Book Club",
    avatarInitials: "BC",
    avatarBg: "#E66C00",
    folderId: "friends",
    pinned: false,
    memberCount: 6,
    refreshSeconds: 60,
    presetId: "w_2@v1",
    status: "ready",
    lastNote: "6 members • 2 words • 60s"
  },
  {
    id: "grp-hiking",
    kind: "group",
    sharedName: "Trail Crew",
    displayLabel: "Friend Group 2 — Trail Crew",
    avatarInitials: "TC",
    avatarBg: "#006BB8",
    folderId: "friends",
    pinned: false,
    memberCount: 4,
    refreshSeconds: 60,
    presetId: "n_4@v1",
    status: "update-pending",
    lastNote: "1 member needs Update QR"
  },
  {
    id: "grp-work",
    kind: "group",
    sharedName: "Design Ops",
    displayLabel: "Design Ops",
    avatarInitials: "DO",
    avatarBg: "#181E29",
    folderId: "work",
    pinned: false,
    memberCount: 8,
    refreshSeconds: 30,
    presetId: "n_6@v1",
    status: "needs-repair",
    lastNote: "Key rotated — re-pair needed"
  },
  {
    id: "pair-sam",
    kind: "pair",
    sharedName: "Just us two",
    personName: "Uncle Sam",
    displayLabel: "Uncle Sam",
    avatarInitials: "US",
    avatarBg: "#4B5565",
    folderId: null,
    pinned: false,
    refreshSeconds: 60,
    presetId: "s_only_5@v1",
    status: "ready",
    lastNote: "Shapes only • 60s"
  }
];

export const SAMPLE_CS_KID_TARGET: ColorShapeValue[] = [
  { color: "blue", shape: "square" },
  { color: "green", shape: "triangle" },
  { color: "yellow", shape: "star" }
];

export const SAMPLE_CS_STD_TARGET: ColorShapeValue[] = [
  { color: "red", shape: "heart" },
  { color: "orange", shape: "diamond" },
  { color: "black", shape: "circle" }
];
