import React, { useState } from "react";
import { Text, View } from "react-native";
import { useAppTheme } from "../design/theme";
import type { PersonRecord } from "../storage/vault";
import { Avatar } from "../ui/avatars";
import { ActionButton, Banner, ScreenShell, SheetModal } from "../ui/controls";

/** Step 1: Confirm blocking a lost/stolen phone (C18, S18). */
export function LostPhoneConfirmView({
  person,
  sharedGroupNames = [],
  onBlock,
  onCancel
}: {
  person: PersonRecord;
  sharedGroupNames?: string[];
  onBlock: () => void;
  onCancel: () => void;
}) {
  const t = useAppTheme();
  return (
    <ScreenShell
      title={`Block ${person.name}’s lost phone?`}
      onBack={onCancel}
      footer={
        <>
          <ActionButton label="Block it on this phone" icon="stop" variant="danger" onPress={onBlock} />
          <ActionButton label="Cancel" variant="secondary" onPress={onCancel} />
        </>
      }
    >
      <View style={{ alignItems: "center", paddingVertical: 8 }}>
        <Avatar name={person.name} photoUri={person.photoUri} size={96} />
      </View>
      <Text style={{ fontSize: 17, lineHeight: 25, color: t.ink }}>
        Whoever has that phone can read out {person.name}’s codes and pass as {person.name}.
      </Text>
      <Banner
        kind="warn"
        body={`This only deletes ${person.name}’s code on YOUR phone — it does not lock or wipe their device. Anyone else who has ${person.name} in Family OTP needs to block it on their own phone too.`}
      />
      {sharedGroupNames.length > 0 ? (
        <Banner
          kind="warn"
          title="Shared groups affected"
          body={`They are also in shared group(s): ${sharedGroupNames.join(", ")}. Open those groups and rotate the shared code too.`}
        />
      ) : null}
    </ScreenShell>
  );
}

/**
 * Step 2: Blocked confirmation screen.
 * C18 strict invariant: NO "Set them up again" button here so a scammer cannot talk
 * someone through blocking and re-adding on the same phone call!
 */
export function LostPhoneBlockedView({
  person,
  sharedGroupNames = [],
  onDone
}: {
  person: PersonRecord;
  sharedGroupNames?: string[];
  onDone: () => void;
}) {
  const t = useAppTheme();
  return (
    <ScreenShell
      title={`${person.name}’s lost phone is blocked`}
      footer={<ActionButton label="Done" variant="primary" onPress={onDone} />}
    >
      <View style={{ alignItems: "center", paddingVertical: 8 }}>
        <Avatar name={person.name} photoUri={person.photoUri} size={96} blocked />
      </View>
      <Text style={{ fontSize: 17, lineHeight: 25, color: t.ink }}>
        Their old 1-on-1 codes will not work on this phone anymore.
      </Text>
      {sharedGroupNames.length > 0 ? (
        <Banner
          kind="warn"
          title="Rotate shared group codes"
          body={`They are also in shared group(s): ${sharedGroupNames.join(", ")}. Open those groups and rotate the shared code too.`}
        />
      ) : null}
      <Banner
        kind="info"
        title="When they have a new phone"
        body={`Wait until you’re completely sure it’s really ${person.name} — call them yourself on a number you know and have them supply the answers to things only you two know. Then tap ${person.name} on your list later to add them again.`}
      />
    </ScreenShell>
  );
}

/** Separate flow when the user later taps a blocked person to re-add or remove them (C10, C18, §12.4). */
export function LostPhoneSureView({
  person,
  onSure,
  onNotYet,
  onRemove
}: {
  person: PersonRecord;
  onSure: () => void;
  onNotYet: () => void;
  onRemove?: () => void;
}) {
  const t = useAppTheme();
  const [confirmRemove, setConfirmRemove] = useState(false);
  return (
    <ScreenShell
      title={`Are you sure it’s ${person.name}?`}
      onBack={onNotYet}
      footer={
        <>
          <ActionButton label="I called them myself — add them again" variant="primary" onPress={onSure} />
          <ActionButton label="Not yet" variant="secondary" onPress={onNotYet} />
          {onRemove ? (
            <ActionButton label={`Remove ${person.name}`} variant="ghost" onPress={() => setConfirmRemove(true)} />
          ) : null}
        </>
      }
    >
      <View style={{ alignItems: "center", paddingVertical: 8 }}>
        <Avatar name={person.name} photoUri={person.photoUri} size={96} blocked />
      </View>
      <Text style={{ fontSize: 17, lineHeight: 25, color: t.ink }}>
        There’s no code to go on right now, so take your time.
      </Text>
      <Banner
        kind="warn"
        title="Did they call you?"
        body={`Hang up and call ${person.name} yourself first. Have them supply the answers to things only the two of you know — don’t give them hints. Anyone rushing you can wait.`}
      />
      {onRemove ? (
        <SheetModal visible={confirmRemove} onClose={() => setConfirmRemove(false)} title={`Remove ${person.name}?`}>
          <Text style={{ fontSize: 16, lineHeight: 23, color: t.inkMuted }}>
            This removes {person.name} from your list and groups permanently.
          </Text>
          <ActionButton
            label={`Remove ${person.name}`}
            variant="danger"
            onPress={() => {
              setConfirmRemove(false);
              onRemove();
            }}
          />
          <ActionButton label="Cancel" variant="secondary" onPress={() => setConfirmRemove(false)} />
        </SheetModal>
      ) : null}
    </ScreenShell>
  );
}
