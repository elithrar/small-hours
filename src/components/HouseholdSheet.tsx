import {
  Badge,
  Button,
  Card,
  Checkbox,
  Heading,
  Icon,
  Separator,
  Switch,
  Text,
  type CrayonColor,
} from "crayons.css";
import { useState } from "react";
import type { HouseholdMember, Logbook, Role } from "../../shared/model";
import { logout, passkey, reason, setPermission } from "../api";
import { useI18n, usePreview, type ErrorKey } from "../i18n";
import { Portrait } from "./Art";
import { ChangePin } from "./ChangePin";
import { ErrorMessage } from "./Feedback";
import { ProfileForm } from "./ProfileForm";
import { Sheet } from "./Sheet";

type Props = {
  slug: string;
  log: Logbook;
  now: number;
  close: () => void;
  refresh: () => Promise<void> | void;
  signedOut: (remember: boolean) => void;
};

const roleColors: Record<Role, CrayonColor> = {
  owner: "yellow",
  editor: "teal",
  viewer: "graphite",
};

export function HouseholdSheet({ slug, log, now, close, refresh, signedOut }: Props) {
  const { t, count, elapsed } = useI18n();
  const preview = usePreview();
  const [step, setStep] = useState<
    "household" | "profile" | "leave" | "passkey" | "pin" | "member"
  >("household");
  const [viewingId, setViewingId] = useState<string>();
  const [remember, setRemember] = useState(true);
  const [status, setStatus] = useState<"keyOn" | "keyOff" | "pinUpdated">();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<ErrorKey | "">("");
  const [memberError, setMemberError] = useState<ErrorKey | "">("");
  const [savingMember, setSavingMember] = useState<string>();
  const [busy, setBusy] = useState(false);

  const canShare = typeof navigator.share === "function";
  const url = location.origin + "/h/" + slug;
  const isOwner = log.me.role === "owner";
  const members = log.members ?? [];
  const others = members.filter((person) => person.id !== log.me.id);
  const viewing = viewingId ? members.find((person) => person.id === viewingId) : undefined;
  const roleLabel = (role: Role) =>
    role === "owner" ? t.owner : role === "editor" ? t.editor : t.viewer;
  const roleDescription = (role: Role) =>
    role === "owner"
      ? t.ownerDescription
      : role === "editor"
        ? t.editorDescription
        : t.viewerDescription;

  async function invite(share: boolean) {
    setError("");
    try {
      if (share && canShare) await navigator.share({ title: "Small Hours", url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setError("copyManually");
      }
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await logout(slug, remember, log.me.id);
      signedOut(remember);
    } catch (e) {
      setError(reason(e));
      setBusy(false);
    }
  }

  async function changePasskey() {
    setBusy(true);
    setError("");
    try {
      await passkey(slug, { action: log.me.passkey ? "remove" : "register" }, log.me.id);
      setStatus(log.me.passkey ? "keyOff" : "keyOn");
      await refresh();
      setStep("household");
    } catch (error) {
      setError(reason(error));
    } finally {
      setBusy(false);
    }
  }

  async function toggleEdit(member: HouseholdMember, allow: boolean) {
    if (savingMember) return;
    setSavingMember(member.id);
    setMemberError("");
    setStatus(undefined);
    try {
      await setPermission(slug, { id: member.id, role: allow ? "editor" : "viewer" }, log.me.id);
      await refresh();
    } catch (error) {
      setMemberError(reason(error));
    } finally {
      setSavingMember(undefined);
    }
  }

  function closeProfile() {
    preview(undefined);
    close();
  }

  if (step === "profile")
    return (
      <Sheet title={t.profile} close={closeProfile}>
        <ProfileForm
          slug={slug}
          initial={log.me}
          done={() => {
            void refresh();
            closeProfile();
          }}
        />
      </Sheet>
    );

  if (step === "pin")
    return (
      <ChangePin
        slug={slug}
        member={log.me.id}
        back={() => setStep("household")}
        close={close}
        done={() => {
          setStatus("pinUpdated");
          setStep("household");
        }}
      />
    );

  if (step === "member" && viewing)
    return (
      <Sheet className="member-card-sheet" title={t.members} close={close}>
        <Card className="member-card" tape color={roleColors[viewing.role]}>
          <Portrait avatar={viewing.avatar} />
          <Heading level={3} dir="auto">
            {viewing.name}
          </Heading>
          <Badge color={roleColors[viewing.role]}>
            {viewing.role === "owner" && <Icon name="star" />}
            {viewing.role === "editor" && <Icon name="pencil" />}
            {roleLabel(viewing.role)}
          </Badge>
          <Text className="member-card-desc">{roleDescription(viewing.role)}</Text>
          <div className="member-card-stats">
            <span>{viewing.entries > 0 ? count("entry", viewing.entries) : t.noEntriesLogged}</span>
            {viewing.lastAt && (
              <span>
                {t.lastEntry} · {elapsed(viewing.lastAt, now)}
              </span>
            )}
          </div>
        </Card>
        <div className="sheet-actions">
          <Button
            variant="outline"
            onClick={() => {
              setViewingId(undefined);
              setStep("household");
            }}
          >
            <Icon name="arrow-left" /> {t.back}
          </Button>
        </div>
      </Sheet>
    );

  const keyAction = log.me.passkey ? t.removeKey : t.addKey;
  if (step === "passkey")
    return (
      <Sheet title={keyAction} close={close} busy={busy}>
        <Text>{log.me.passkey ? t.removeHint : t.keyHint}</Text>
        <ErrorMessage message={error} />
        <div className="sheet-actions">
          <Button variant="outline" disabled={busy} onClick={close}>
            {t.cancel}
          </Button>
          <Button loading={busy} onClick={() => void changePasskey()}>
            {keyAction}
          </Button>
        </div>
      </Sheet>
    );

  if (step === "leave")
    return (
      <Sheet title={t.confirmSignOut} close={close} busy={busy}>
        <div className="remember">
          <Checkbox disabled={busy} checked={remember} onCheckedChange={setRemember}>
            {t.rememberMe}
          </Checkbox>
          <Text>
            {log.me.passkey ? t.signOutProtected : remember ? t.signOutHint : t.forgetHint}
          </Text>
        </div>
        <ErrorMessage message={error} />
        <div className="sheet-actions">
          <Button variant="outline" disabled={busy} onClick={close}>
            {t.cancel}
          </Button>
          <Button color="red" loading={busy} onClick={() => void signOut()}>
            {t.signOut}
          </Button>
        </div>
      </Sheet>
    );

  return (
    <Sheet className="household" close={close} title={t.household}>
      <section className="invite">
        <Heading level={3}>{slug}</Heading>
        <Text>{t.sharePIN}</Text>
        <div className="sheet-actions">
          <Button variant={canShare ? "outline" : "solid"} onClick={() => void invite(false)}>
            <Icon name={copied ? "check" : "copy"} />
            <span role="status">{copied ? t.copied : t.copyLink}</span>
          </Button>
          {canShare && (
            <Button onClick={() => void invite(true)}>
              <Icon name="upload" />
              {t.share}
            </Button>
          )}
        </div>
        {error && (
          <>
            <ErrorMessage message={error} />
            <code>{url}</code>
          </>
        )}
      </section>
      <Separator />
      <section className="members-section" aria-label={t.members}>
        <div className="members-header">
          <Heading level={3}>{t.members}</Heading>
          {isOwner && others.length > 0 && <Text className="members-hint">{t.editorsHint}</Text>}
        </div>
        <ul className="member-list">
          <li className="member-row is-me">
            <Portrait avatar={log.me.avatar} />
            <div className="member-meta">
              <span className="member-name" dir="auto">
                {log.me.name}
              </span>
              {log.me.role && (
                <Badge color={roleColors[log.me.role]}>
                  {log.me.role === "owner" && <Icon name="star" />}
                  {log.me.role === "editor" && <Icon name="pencil" />}
                  {roleLabel(log.me.role)}
                </Badge>
              )}
            </div>
            <Button size="sm" variant="outline" onClick={() => setStep("profile")}>
              <Icon name="pencil" /> {t.editProfile}
            </Button>
          </li>
          {others.map((person) => (
            <li className="member-row" key={person.id}>
              <Button
                variant="ghost"
                className="member-trigger"
                aria-label={t.viewMember(person.name)}
                onClick={() => {
                  setMemberError("");
                  setViewingId(person.id);
                  setStep("member");
                }}
              >
                <Portrait avatar={person.avatar} />
                <span className="member-meta">
                  <span className="member-name" dir="auto">
                    {person.name}
                  </span>
                  {isOwner && <span className="member-sub">{roleLabel(person.role)}</span>}
                </span>
                {!isOwner && (
                  <>
                    <Badge color={roleColors[person.role]}>
                      {person.role === "owner" && <Icon name="star" />}
                      {person.role === "editor" && <Icon name="pencil" />}
                      {roleLabel(person.role)}
                    </Badge>
                    <Icon name="chevron-right" className="member-chevron" />
                  </>
                )}
              </Button>
              {isOwner && (
                <Switch
                  color="teal"
                  checked={person.role === "editor"}
                  disabled={savingMember === person.id}
                  aria-label={t.allowEdit(person.name)}
                  onCheckedChange={(checked) => void toggleEdit(person, checked)}
                >
                  {t.editPermission}
                </Switch>
              )}
            </li>
          ))}
        </ul>
        <ErrorMessage message={memberError} />
      </section>
      <div className="account-actions">
        <Button
          className="passkey"
          size="sm"
          variant="ghost"
          onClick={() => {
            setError("");
            setStep("passkey");
          }}
        >
          <Icon name="lock" /> {keyAction}
        </Button>
        {isOwner && (
          <Button
            className="change-pin"
            size="sm"
            variant="ghost"
            onClick={() => {
              setError("");
              setStatus(undefined);
              setStep("pin");
            }}
          >
            <Icon name="settings" /> {t.changePIN}
          </Button>
        )}
      </div>
      {status && (
        <Text className="status-note" role="status">
          {t[status]}
        </Text>
      )}
      <div className="house-options">
        <Text>
          <Icon name="clock" /> {log.zone.replaceAll("_", " ")}
        </Text>
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setError("");
            setStep("leave");
          }}
        >
          {t.signOut}
        </Button>
      </div>
    </Sheet>
  );
}
