import { Button, Checkbox, Heading, Icon, Separator, Text } from "crayons.css";
import { useState } from "react";
import type { Logbook } from "../../shared/model";
import { logout, passkey, reason } from "../api";
import { useI18n, usePreview, type ErrorKey } from "../i18n";
import { Portrait } from "./Art";
import { ErrorMessage } from "./Feedback";
import { ProfileForm } from "./ProfileForm";
import { Sheet } from "./Sheet";

type Props = {
  slug: string;
  log: Logbook;
  close: () => void;
  refresh: () => void;
  signedOut: (remember: boolean) => void;
};

export function HouseholdSheet({ slug, log, close, refresh, signedOut }: Props) {
  const { t } = useI18n();
  const preview = usePreview();
  const [step, setStep] = useState<"household" | "profile" | "leave" | "passkey">("household");
  const [remember, setRemember] = useState(true);
  const [passkeyStatus, setPasskeyStatus] = useState<"keyOn" | "keyOff">();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<ErrorKey | "">("");
  const [busy, setBusy] = useState(false);

  const canShare = typeof navigator.share === "function";
  const url = location.origin + "/h/" + slug;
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
      setPasskeyStatus(log.me.passkey ? "keyOff" : "keyOn");
      refresh();
      setStep("household");
    } catch (error) {
      setError(reason(error));
    } finally {
      setBusy(false);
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
            refresh();
            closeProfile();
          }}
        />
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
      <div className="member">
        <Portrait avatar={log.me.avatar} />
        <Heading level={3} dir="auto">
          {log.me.name}
        </Heading>
        <Button size="sm" variant="outline" onClick={() => setStep("profile")}>
          <Icon name="pencil" /> {t.editProfile}
        </Button>
      </div>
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
      {passkeyStatus && <Text role="status">{t[passkeyStatus]}</Text>}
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
