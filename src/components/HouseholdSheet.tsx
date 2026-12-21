import { Button, Heading, Icon, Separator, Text } from "crayons.css";
import { useState } from "react";
import type { Logbook } from "../../shared/model";
import { logout, reason } from "../api";
import { Portrait } from "./Art";
import { ErrorMessage } from "./Feedback";
import { ProfileForm } from "./ProfileForm";
import { Sheet } from "./Sheet";

type Props = {
  slug: string;
  log: Logbook;
  close: () => void;
  refresh: () => void;
  back: () => void;
};

export function HouseholdSheet({ slug, log, close, refresh, back }: Props) {
  const [step, setStep] = useState<"household" | "profile" | "leave">("household");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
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
        setError("Copy this link and send it to your household.");
      }
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      await logout(slug);
      back();
    } catch (e) {
      setError(reason(e));
      setBusy(false);
    }
  }

  if (step === "profile")
    return (
      <Sheet title="Your profile" close={close}>
        <ProfileForm
          slug={slug}
          initial={log.me}
          done={() => {
            refresh();
            close();
          }}
        />
      </Sheet>
    );

  if (step === "leave")
    return (
      <Sheet title="Sign out?" close={close} busy={busy}>
        <Text>Rejoining requires the PIN. Your old entries will be read-only.</Text>
        <ErrorMessage message={error} />
        <div className="sheet-actions">
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button color="red" loading={busy} onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </Sheet>
    );

  return (
    <Sheet className="household" close={close} title="Your household">
      <section className="invite">
        <Heading level={3}>{slug}</Heading>
        <Text>Send this link and share the PIN separately.</Text>
        <div className="sheet-actions">
          <Button variant={canShare ? "outline" : "solid"} onClick={() => void invite(false)}>
            <Icon name={copied ? "check" : "copy"} />
            <span role="status">{copied ? "Copied!" : "Copy link"}</span>
          </Button>
          {canShare && (
            <Button onClick={() => void invite(true)}>
              <Icon name="upload" />
              Share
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
          <Icon name="pencil" /> Edit profile
        </Button>
      </div>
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
          Sign out
        </Button>
      </div>
    </Sheet>
  );
}
