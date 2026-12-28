import React, { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ThemeProvider, useAppTheme, type AppTheme } from "../design/theme";
import { OTP_COLORS, OTP_SHAPES } from "../design/palette";
import { WORDLIST_V1 } from "../core/wordlist";
import {
  SENTENCE_ADJS,
  SENTENCE_NOUNS,
  SENTENCE_NUMS,
  SENTENCE_VERBS
} from "../core/sentencesData";
import { encodeBytesToSentences, SENTENCE_PAYLOAD_BYTES } from "../core/sentences";
import { createSwapOfferV2 } from "../core/swapV2";
import { CodeTokenSvg } from "../ui/controls";
import { FamilyOtpV2App } from "../v2/FamilyOtpV2App";
import type { V2Route } from "../v2/types";
import {
  CURRENT_TERMS_VERSION,
  EMPTY_METADATA,
  groupSecretKey,
  MemoryVaultAdapter,
  personSecretKey,
  SECRET_KEY_PARENT_PIN,
  type GroupRecord,
  type PersonRecord
} from "../storage/vault";
import { hashParentPin } from "../state/storeHelpers";
import { bytesToHex, randomBytes } from "../core/encoding";
import { encodeGroupInvite } from "../core/groupInvite";

function makeSeededVault(appearance: AppTheme = "light", childMode = false, deterministic = false): MemoryVaultAdapter {
  const vault = new MemoryVaultAdapter();
  const now = Math.floor(Date.now() / 1000);
  const makeSecret = (seed: number) => {
    if (!deterministic) return randomBytes(32);
    const out = new Uint8Array(32);
    for (let i = 0; i < 32; i++) out[i] = (seed * 73 + i * 37 + 19) & 0xff;
    return out;
  };
  const specs: Array<{ id: string; name: string; preset: PersonRecord["theirPresetId"]; myPreset: PersonRecord["myPresetId"]; rate: 30 | 60 | 120 | 300; pinned: boolean; usual: boolean }> = [
    { id: "11111111-1111-4111-8111-111111111101", name: "Maya", preset: "cs_kid_3@v1", myPreset: "cs_kid_3@v1", rate: 120, pinned: true, usual: false },
    { id: "11111111-1111-4111-8111-111111111102", name: "Sarah", preset: "n_6@v1", myPreset: "n_6@v1", rate: 60, pinned: true, usual: true },
    { id: "11111111-1111-4111-8111-111111111103", name: "Ben", preset: "n_6@v1", myPreset: "n_6@v1", rate: 60, pinned: true, usual: true },
    { id: "11111111-1111-4111-8111-111111111104", name: "Teddy", preset: "w_2@v1", myPreset: "w_2@v1", rate: 300, pinned: false, usual: false },
    { id: "11111111-1111-4111-8111-111111111105", name: "Vanessa", preset: "c_only_5@v1", myPreset: "s_only_5@v1", rate: 30, pinned: false, usual: false },
    { id: "11111111-1111-4111-8111-111111111106", name: "Elena", preset: "n_4@v1", myPreset: "n_6@v1", rate: 60, pinned: false, usual: true },
    { id: "11111111-1111-4111-8111-111111111107", name: "David", preset: "cs_std_3@v1", myPreset: "n_6@v1", rate: 60, pinned: false, usual: true },
    { id: "11111111-1111-4111-8111-111111111108", name: "Priya", preset: "n_6@v1", myPreset: "n_6@v1", rate: 60, pinned: false, usual: true }
  ];

  const people: PersonRecord[] = specs.map((s) => ({
    id: s.id,
    name: s.name,
    pinned: s.pinned,
    status: "active",
    mySpeakerId: `22222222-2222-4222-8222-${s.id.slice(-12)}`,
    theirSpeakerId: `33333333-3333-4333-8333-${s.id.slice(-12)}`,
    myPresetId: s.myPreset,
    myPeriodSeconds: s.rate,
    theirPresetId: s.preset,
    theirPeriodSeconds: s.rate,
    usesMyUsualStyle: s.usual,
    pairedAtSec: s.name === "Elena" ? now : now - 30 * 86400,
    backupEpoch: 1,
    backupFormat: "words4",
    backupBurnedMySlots: [],
    backupBurnedTheirSlots: []
  }));

  const familyGroupId = "44444444-4444-4444-8444-444444444401";
  const groups: GroupRecord[] = [
    {
      id: familyGroupId,
      name: "My Family",
      memberIds: [specs[0].id, specs[1].id, specs[2].id],
      pinned: true,
      sharedCodeEnabled: true,
      sharedPresetId: "n_6@v1",
      sharedPeriodSeconds: 300,
      sharedCreatedAtSec: now - 5 * 86400
    },
    { id: "44444444-4444-4444-8444-444444444402", name: "My Coworkers", memberIds: [specs[3].id, specs[4].id, specs[7].id], pinned: false },
    { id: "44444444-4444-4444-8444-444444444403", name: "My Friends", memberIds: [specs[5].id, specs[6].id, specs[1].id], pinned: false }
  ];

  void vault.setSecretString(groupSecretKey(familyGroupId), bytesToHex(makeSecret(99)));

  for (let i = 0; i < specs.length; i++) {
    void vault.setSecretString(personSecretKey(specs[i].id), bytesToHex(makeSecret(i + 1)));
  }
  if (childMode) {
    void vault.setSecretString(SECRET_KEY_PARENT_PIN, hashParentPin("1234"));
  }
  void vault.saveMetadata({
    ...EMPTY_METADATA,
    schemaVersion: 2,
    onboarded: true,
    termsAcceptedVersion: CURRENT_TERMS_VERSION,
    termsAcceptedAtSec: now,
    defaultDisplayName: "Alex",
    appearance,
    childMode,
    people,
    groups
  });
  void vault.setSentinel(true);
  return vault;
}

function makeDemoPeerOffer() {
  return createSwapOfferV2({
    presetId: "w_2@v1",
    periodSeconds: 120,
    nowSec: Math.floor(Date.now() / 1000)
  });
}

function makeDemoGroupInvite() {
  return encodeGroupInvite({
    groupId: "55555555-5555-4555-8555-555555555509",
    name: "Sunday Dinner",
    presetId: "n_6@v1",
    periodSeconds: 300,
    secret: randomBytes(32),
    nowSec: Math.floor(Date.now() / 1000)
  });
}

function Frame({
  appearance = "light",
  childMode = false,
  initialRoute
}: {
  appearance?: AppTheme;
  childMode?: boolean;
  initialRoute?: V2Route;
}) {
  const vault = useMemo(() => makeSeededVault(appearance, childMode), [appearance, childMode]);
  const [theme, setTheme] = useState<AppTheme>(appearance);
  const [demoPeer, setDemoPeer] = useState(() => makeDemoPeerOffer());
  const [demoGroupInvite, setDemoGroupInvite] = useState(() => makeDemoGroupInvite());
  const [copiedKind, setCopiedKind] = useState<"sentences" | "qr" | "group" | null>(null);

  const copyText = (text: string, kind: "sentences" | "qr" | "group") => {
    void navigator.clipboard?.writeText(text).then(
      () => {
        setCopiedKind(kind);
        setTimeout(() => setCopiedKind((prev) => (prev === kind ? null : prev)), 2000);
      },
      () => {
        setCopiedKind(null);
      }
    );
  };

  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "flex-start", gap: 20, padding: 24, background: "#E5E5E5", minHeight: "100vh", fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <div style={{ width: 390, height: 844, display: "flex", flexDirection: "column", overflow: "hidden", borderRadius: 28, boxShadow: "0 16px 40px rgba(0,0,0,.18)" }}>
        <SafeAreaProvider>
          <ThemeProvider theme={theme} cvd="normal">
            <FamilyOtpV2App
              vault={vault}
              initialRoute={initialRoute}
              mockAuthResult="authenticated"
              onAppearanceChange={(p) => setTheme(p === "system" ? "light" : p)}
            />
          </ThemeProvider>
        </SafeAreaProvider>
      </div>
      <div style={{ width: 290, background: "#FFFFFF", border: "1px solid #D4D4D8", borderRadius: 16, padding: 14, boxShadow: "0 8px 24px rgba(0,0,0,.08)", display: "flex", flexDirection: "column", gap: 10, color: "#18181B" }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 800 }}>Storybook test helper — pretend second phone</div>
          <p style={{ margin: "4px 0 0", fontSize: 12, lineHeight: 1.4, color: "#52525B" }}>
            Paste into <strong>Add → Scan theirs → Paste text</strong> to walk through the full Name → 6 Safety Words → Done flow.
          </p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <button
            type="button"
            onClick={() => copyText(demoPeer.sentencePayload, "sentences")}
            style={{ padding: "8px 10px", borderRadius: 10, border: "1px solid #18181B", background: "#18181B", color: "#FFFFFF", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            {copiedKind === "sentences" ? "Copied 4 sentences!" : "Copy demo peer’s 4 sentences"}
          </button>
          <button
            type="button"
            onClick={() => copyText(demoPeer.qrPayload, "qr")}
            style={{ padding: "8px 10px", borderRadius: 10, border: "1px solid #D4D4D8", background: "#F4F4F5", color: "#18181B", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            {copiedKind === "qr" ? "Copied FOTP2. code!" : "Copy short FOTP2. code"}
          </button>
          <button
            type="button"
            onClick={() => copyText(demoGroupInvite.url, "group")}
            style={{ padding: "8px 10px", borderRadius: 10, border: "1px solid #18181B", background: "#FFFFFF", color: "#18181B", fontSize: 12, fontWeight: 700, cursor: "pointer" }}
          >
            {copiedKind === "group" ? "Copied group invite!" : "Copy demo shared group invite"}
          </button>
          <button
            type="button"
            onClick={() => {
              setDemoPeer(makeDemoPeerOffer());
              setDemoGroupInvite(makeDemoGroupInvite());
              setCopiedKind(null);
            }}
            style={{ padding: "6px 10px", borderRadius: 10, border: "1px solid #E4E4E7", background: "#FFFFFF", color: "#52525B", fontSize: 11, fontWeight: 600, cursor: "pointer" }}
          >
            Fresh demo codes (10-min TTL)
          </button>
        </div>
        <div style={{ background: "#F7F6F3", border: "1px solid #E4E4E7", borderRadius: 10, padding: 8, fontSize: 11, lineHeight: 1.45, userSelect: "all", color: "#27272A" }}>
          {demoPeer.sentencePayload}
        </div>
      </div>
    </div>
  );
}

export default {
  title: "App/Family OTP v3.1 (Real App)",
  parameters: { canvas: "wide" }
} satisfies Meta;

type S = StoryObj;
export const Light: S = { render: () => <Frame appearance="light" /> };
export const Dark: S = { render: () => <Frame appearance="dark" /> };
export const HighContrast: S = { render: () => <Frame appearance="high-contrast" /> };
export const ChildMode: S = { render: () => <Frame appearance="light" childMode /> };
export const AddSomeonePerPersonStyle: S = {
  render: () => <Frame appearance="light" initialRoute={{ name: "add", initialTab: "mine" }} />
};
export const TextsAndOlderTimestamps: S = {
  render: () => <Frame appearance="light" initialRoute={{ name: "messages" }} />
};
export const SettingsAndPermissions: S = {
  render: () => <Frame appearance="light" initialRoute={{ name: "settings" }} />
};

function StoreCaptureView() {
  const shot = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("shot") ?? "home" : "home";
  const childMode = shot === "limited";
  const vault = useMemo(() => makeSeededVault("light", childMode, true), [childMode]);
  const initialRoute = useMemo<V2Route>(() => {
    switch (shot) {
      case "teddy":
        return { name: "person", personId: "11111111-1111-4111-8111-111111111104" };
      case "maya":
        return { name: "person", personId: "11111111-1111-4111-8111-111111111101" };
      case "group":
        return { name: "group", groupId: "44444444-4444-4444-8444-444444444401" };
      case "mycodes":
        return { name: "my-codes" };
      case "limited":
        return { name: "child" };
      default:
        return { name: "home" };
    }
  }, [shot]);

  return (
    <div style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", overflow: "hidden", display: "flex", flexDirection: "column", background: "#F7F6F3" }}>
      <SafeAreaProvider>
        <ThemeProvider theme="light" cvd="normal">
          <FamilyOtpV2App
            vault={vault}
            initialRoute={initialRoute}
            mockAuthResult="authenticated"
          />
        </ThemeProvider>
      </SafeAreaProvider>
    </div>
  );
}

export const StoreCapture: S = {
  parameters: { layout: "fullscreen" },
  render: () => <StoreCaptureView />
};

type SentenceTab = "nums" | "adjs" | "verbs" | "nouns";

function makeDemoSentenceSample(): string {
  const bytes = new Uint8Array(SENTENCE_PAYLOAD_BYTES);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = (i * 37 + 19) & 0xff;
  }
  return encodeBytesToSentences(bytes);
}

function BanksInspectorInner({
  previewTheme,
  setPreviewTheme
}: {
  previewTheme: AppTheme;
  setPreviewTheme: (next: AppTheme) => void;
}) {
  const t = useAppTheme();
  const [wordFilter, setWordFilter] = useState("");
  const [sentenceTab, setSentenceTab] = useState<SentenceTab>("nums");
  const [sentenceFilter, setSentenceFilter] = useState("");

  const sampleSentences = useMemo(() => makeDemoSentenceSample(), []);

  const filteredCodeWords = useMemo(() => {
    const q = wordFilter.trim().toLowerCase();
    if (!q) return WORDLIST_V1;
    return WORDLIST_V1.filter((w) => w.includes(q));
  }, [wordFilter]);

  const sentenceLists: Record<SentenceTab, { label: string; words: readonly string[] }> = {
    nums: { label: `Numbers (${SENTENCE_NUMS.length})`, words: SENTENCE_NUMS },
    adjs: { label: `Adjectives (${SENTENCE_ADJS.length})`, words: SENTENCE_ADJS },
    verbs: { label: `Verbs (${SENTENCE_VERBS.length})`, words: SENTENCE_VERBS },
    nouns: { label: `Nouns (${SENTENCE_NOUNS.length.toLocaleString()})`, words: SENTENCE_NOUNS }
  };

  const activeSentenceWords = sentenceLists[sentenceTab].words;
  const filteredSentenceWords = useMemo(() => {
    const q = sentenceFilter.trim().toLowerCase();
    if (!q) return activeSentenceWords;
    return activeSentenceWords.filter((w) => w.includes(q));
  }, [activeSentenceWords, sentenceFilter]);

  const cardStyle: React.CSSProperties = {
    background: t.surface,
    border: `${t.isHighContrast ? 2 : 1}px solid ${t.isHighContrast ? t.borderStrong : t.border}`,
    borderRadius: 16,
    padding: 16
  };

  const chipStyle = (selected: boolean): React.CSSProperties => ({
    padding: "8px 14px",
    borderRadius: 999,
    border: `1px solid ${selected ? t.accent : t.controlBorder}`,
    background: selected ? t.accent : t.surface,
    color: selected ? t.accentInk : t.ink,
    fontWeight: 700,
    fontSize: 13,
    cursor: "pointer"
  });

  const inputStyle: React.CSSProperties = {
    width: "100%",
    maxWidth: 360,
    padding: "10px 12px",
    borderRadius: 12,
    border: `1px solid ${t.isHighContrast ? t.borderStrong : t.controlBorder}`,
    background: t.surface,
    color: t.ink,
    fontSize: 14,
    outline: "none"
  };

  const badgeStyle = (kid: boolean): React.CSSProperties => ({
    display: "inline-block",
    padding: "2px 8px",
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
    background: kid ? t.matchBg : t.accentSoft,
    color: kid ? t.matchInk : t.ink
  });

  return (
    <div style={{ minHeight: "100vh", background: t.bg, color: t.ink, padding: 24, fontFamily: "system-ui, -apple-system, sans-serif" }}>
      <div style={{ maxWidth: 1080, margin: "0 auto", display: "flex", flexDirection: "column", gap: 28 }}>
        <header style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800 }}>Word, Color &amp; Shape Banks</h1>
            <p style={{ margin: "6px 0 0", fontSize: 14, color: t.inkMuted }}>
              Inspect every token used for live passcodes, backup phrases, safety words, and far-away 4-sentence pairing.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {(["light", "dark", "high-contrast"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPreviewTheme(mode)}
                style={chipStyle(previewTheme === mode)}
              >
                {mode === "light" ? "Light" : mode === "dark" ? "Dark" : "High Contrast"}
              </button>
            ))}
          </div>
        </header>

        {/* Color Bank */}
        <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Color Bank ({OTP_COLORS.length} colors)</h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: t.inkMuted }}>
              Each color has a distinct CVD-safe fill pattern alongside its hex swatch so color-blind readers never rely on hue alone.
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 12 }}>
            {OTP_COLORS.map((c) => (
              <div key={c.id} style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <CodeTokenSvg color={c.id} shape="circle" size={52} showPatterns={true} />
                    <CodeTokenSvg color={c.id} shape="circle" size={52} showPatterns={false} />
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <strong style={{ fontSize: 17 }}>{c.label}</strong>
                    <span style={{ fontSize: 12, color: t.inkMuted, fontFamily: "ui-monospace, monospace" }}>{c.hex}</span>
                    <span style={{ fontSize: 12, color: t.inkMuted }}>Pattern: {c.patternLabel}</span>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11, color: t.inkSubtle }}>
                  <span style={badgeStyle(c.kidSet)}>
                    {c.kidSet ? "Simple (4-color kid set)" : "Standard (6-color set)"}
                  </span>
                  <span>Left: patterned · Right: solid</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Shape Bank + Matrix */}
        <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Shape Bank ({OTP_SHAPES.length} shapes)</h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: t.inkMuted }}>
              Monochrome high-contrast silhouettes used in Shapes Only, Colors &amp; Shapes (Simple: 4×4), and Colors &amp; Shapes (Standard: 6×6).
            </p>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 12 }}>
            {OTP_SHAPES.map((s) => (
              <div key={s.id} style={{ ...cardStyle, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                <CodeTokenSvg shape={s.id} size={52} />
                <strong style={{ fontSize: 15 }}>{s.label}</strong>
                <span style={badgeStyle(s.kidSet)}>
                  {s.kidSet ? "Simple (4-shape kid set)" : "Standard (6-shape set)"}
                </span>
              </div>
            ))}
          </div>

          <div style={{ ...cardStyle, overflowX: "auto" }}>
            <h3 style={{ margin: "0 0 10px", fontSize: 15, fontWeight: 800 }}>Color × Shape preview matrix (36 combinations)</h3>
            <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 420 }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", padding: "6px 8px", fontSize: 12, color: t.inkMuted }}>Color \ Shape</th>
                  {OTP_SHAPES.map((s) => (
                    <th key={s.id} style={{ textAlign: "center", padding: "6px 8px", fontSize: 12, color: t.inkMuted }}>
                      {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {OTP_COLORS.map((c) => (
                  <tr key={c.id} style={{ borderTop: `1px solid ${t.border}` }}>
                    <td style={{ padding: "8px", fontSize: 13, fontWeight: 700 }}>{c.label}</td>
                    {OTP_SHAPES.map((s) => (
                      <td key={`${c.id}-${s.id}`} style={{ textAlign: "center", padding: "8px" }}>
                        <CodeTokenSvg color={c.id} shape={s.id} size={30} showPatterns={true} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Code Word Bank */}
        <section style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Code Word Bank (WORDLIST_V1 — {WORDLIST_V1.length.toLocaleString()} words)</h2>
              <p style={{ margin: "4px 0 0", fontSize: 13, color: t.inkMuted }}>
                Powers 2 Words (1 in 1M), 3 Words (1 in 1.07B), Backup Phrases, and 6 Safety Words. Homophone-filtered, 4–7 letters, A–Z sorted.
              </p>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", maxWidth: 420 }}>
              <input
                type="text"
                value={wordFilter}
                onChange={(e) => setWordFilter(e.target.value)}
                placeholder="Filter 1,024 words..."
                aria-label="Filter code word bank"
                style={inputStyle}
              />
              <span style={{ fontSize: 12, color: t.inkMuted, whiteSpace: "nowrap" }}>
                {filteredCodeWords.length.toLocaleString()} shown
              </span>
            </div>
          </div>
          <div
            style={{
              maxHeight: 360,
              overflowY: "auto",
              border: `1px solid ${t.border}`,
              borderRadius: 12,
              padding: 12,
              background: t.bg,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))",
              gap: 6
            }}
          >
            {filteredCodeWords.map((w) => (
              <span
                key={w}
                style={{
                  fontSize: 13,
                  padding: "4px 8px",
                  borderRadius: 8,
                  background: t.surface,
                  border: `1px solid ${t.border}`,
                  fontFamily: "ui-monospace, monospace"
                }}
              >
                {w}
              </span>
            ))}
          </div>
        </section>

        {/* 4-Sentence Pairing Word Banks */}
        <section style={{ ...cardStyle, display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>4-Sentence Pairing Word Banks (far-away text pairing only)</h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: t.inkMuted }}>
              Only used as the far-away text alternative to scanning a QR code: encodes a 38-byte one-time public key as 4 silly English sentences.
            </p>
          </div>
          <div
            style={{
              background: t.bg,
              border: `1px solid ${t.border}`,
              borderRadius: 12,
              padding: 12,
              fontSize: 13,
              lineHeight: 1.6
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, textTransform: "uppercase", color: t.inkSubtle, marginBottom: 4 }}>
              Sample generated 4-sentence pairing text
            </div>
            <div>{sampleSentences}</div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {(["nums", "adjs", "verbs", "nouns"] as const).map((tabKey) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => {
                    setSentenceTab(tabKey);
                    setSentenceFilter("");
                  }}
                  style={chipStyle(sentenceTab === tabKey)}
                >
                  {sentenceLists[tabKey].label}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input
                type="text"
                value={sentenceFilter}
                onChange={(e) => setSentenceFilter(e.target.value)}
                placeholder={`Filter ${sentenceLists[sentenceTab].label.toLowerCase()}...`}
                aria-label="Filter sentence word bank"
                style={{ ...inputStyle, width: 220 }}
              />
              <span style={{ fontSize: 12, color: t.inkMuted, whiteSpace: "nowrap" }}>
                {filteredSentenceWords.length.toLocaleString()} shown
              </span>
            </div>
          </div>
          <div
            style={{
              maxHeight: 320,
              overflowY: "auto",
              border: `1px solid ${t.border}`,
              borderRadius: 12,
              padding: 12,
              background: t.bg,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))",
              gap: 6
            }}
          >
            {filteredSentenceWords.map((w) => (
              <span
                key={w}
                style={{
                  fontSize: 13,
                  padding: "4px 8px",
                  borderRadius: 8,
                  background: t.surface,
                  border: `1px solid ${t.border}`,
                  fontFamily: "ui-monospace, monospace"
                }}
              >
                {w}
              </span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function BanksInspector() {
  const [previewTheme, setPreviewTheme] = useState<AppTheme>("light");
  return (
    <ThemeProvider theme={previewTheme} cvd="normal">
      <BanksInspectorInner previewTheme={previewTheme} setPreviewTheme={setPreviewTheme} />
    </ThemeProvider>
  );
}

export const WordColorShapeBanks: S = {
  render: () => <BanksInspector />
};
