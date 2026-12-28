import React, { useState } from "react";
import { View } from "react-native";
import { useFamilyOtp } from "../../../state/store";
import { Block, Field, Plain, Say, Screen, T, Tap, useAppTheme } from "../../../ui";
import { getScopeDisplayTitle, type AppRoute } from "../types";
import { everyoneElse, Bleed, Crowd, listNames, usePhoneBack } from "./bits";

/** Folders are shelves: you see who is standing on each one. */
export function LiveFoldersView({ back, onGo }: { back?: AppRoute; onGo: (r: AppRoute) => void }) {
  const { meta, createFolder, renameFolder, deleteFolder } = useFamilyOtp();
  const [page, setPage] = useState<"list" | "new" | string>("list");
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const [sure, setSure] = useState(false);

  const open = (p: string, name = "") => {
    setPage(p);
    setText(name);
    setWrong(null);
    setSure(false);
  };
  usePhoneBack(page !== "list", () => open("list"));

  const taken = (name: string, except?: string) => {
    const clean = name.trim().toLowerCase();
    return meta.folders.some((f) => f.id !== except && f.name.trim().toLowerCase() === clean);
  };

  if (page !== "list") {
    const folder = meta.folders.find((f) => f.id === page);
    const inside = folder ? meta.scopes.filter((s) => s.folderId === folder.id) : [];
    const save = async () => {
      const name = text.trim();
      if (taken(name, folder?.id)) {
        setWrong(`You already have a folder called ${name}.`);
        return;
      }
      try {
        if (folder) await renameFolder(folder.id, name);
        else await createFolder(name);
        open("list");
      } catch (e) {
        setWrong(e instanceof Error ? e.message : "That didn’t save. Try again.");
      }
    };
    return (
      <Screen title={folder ? folder.name : "New folder"} onBack={() => open("list")} foot={<Block label={folder ? "Save the name" : "Make the folder"} disabled={!text.trim()} onPress={() => void save()} />}>
        <Field
          label="Folder name"
          value={text}
          onChangeText={(v) => {
            setText(v);
            setWrong(null);
          }}
          error={wrong}
          hint={folder ? undefined : "Family, friends, work. Whatever you like."}
        />
        {folder ? (
          <View style={{ gap: 12, paddingTop: 12 }}>
            {inside.length > 0 ? <Crowd names={everyoneElse(inside)} width={350} max={120} /> : null}
            <T size="lead">{inside.length > 0 ? `${listNames(inside.map(getScopeDisplayTitle), 5)}. They stay on your phone if you remove the folder.` : "Nobody is in this folder."}</T>
            {sure ? (
              <Bleed>
                <Block
                  kind="alert"
                  label={`Yes, remove ${folder.name}`}
                  onPress={async () => {
                    try {
                      await deleteFolder(folder.id);
                      open("list");
                    } catch (e) {
                      setWrong(e instanceof Error ? e.message : "That didn’t work. Try again.");
                    }
                  }}
                />
                <View style={{ paddingHorizontal: 20 }}>
                  <Plain label="Keep it" onPress={() => setSure(false)} />
                </View>
              </Bleed>
            ) : (
              <Plain label="Remove this folder" onPress={() => setSure(true)} />
            )}
          </View>
        ) : null}
      </Screen>
    );
  }

  const loose = meta.scopes.filter((s) => !s.folderId || !meta.folders.some((f) => f.id === s.folderId));
  return (
    <Screen
      title="Folders"
      note={meta.folders.length ? "Tap one to rename or remove it." : undefined}
      tone="board"
      onBack={() => onGo(back ?? { name: "home" })}
      gap={8}
      foot={<Block label="New folder" onPress={() => open("new")} />}
    >
      {meta.folders.length === 0 ? (
        <View style={{ gap: 12, paddingBottom: 24 }}>
          <T size="title">No folders yet</T>
          <T size="lead">With more than a few people, sorting them into Family, Friends or Work makes them quicker to find.</T>
        </View>
      ) : null}
      {meta.folders.map((f) => {
        const inside = meta.scopes.filter((s) => s.folderId === f.id);
        return <Shelf key={f.id} name={f.name} scopes={inside.map(getScopeDisplayTitle)} people={everyoneElse(inside)} onPress={() => open(f.id, f.name)} />;
      })}
      {loose.length > 0 ? <Shelf name="No folder" scopes={loose.map(getScopeDisplayTitle)} people={everyoneElse(loose)} /> : null}
      <T quiet style={{ paddingTop: 16 }}>
        Put someone in a folder from their own settings. Folders are only on your phone.
      </T>
    </Screen>
  );
}

function Shelf({ name, scopes, people, onPress }: { name: string; scopes: string[]; people: string[]; onPress?: () => void }) {
  const t = useAppTheme();
  const body = (
    <View style={{ paddingTop: 16 }}>
      <View style={{ minHeight: 84, justifyContent: "flex-end", borderBottomWidth: 6, borderBottomColor: t.surfaceMuted }}>
        {people.length > 0 ? <Crowd names={people.slice(0, 6)} width={350} max={84} /> : <T quiet style={{ paddingBottom: 12 }}>Empty</T>}
      </View>
      <T size="name" style={{ paddingTop: 8 }}>
        {name}
      </T>
      {scopes.length > 0 ? <T quiet>{listNames(scopes, 4)}</T> : null}
    </View>
  );
  return onPress ? (
    <Tap label={`${name} folder. ${scopes.length ? listNames(scopes) : "Empty"}`} hint="Rename or remove" onPress={onPress}>
      {body}
    </Tap>
  ) : (
    body
  );
}
