import { Button, Field, Heading, Icon, Input, Text } from "crayons.css";
import { useState } from "react";
import {
  defaultLanguage,
  slugPattern,
  type Logbook,
  type Profile,
  type Setup,
} from "../shared/model";
import { ApiError, passkey, reason, rememberedProfile } from "./api";
import { ErrorMessage } from "./components/Feedback";
import { Sheet } from "./components/Sheet";
import { Dawn, Portrait, Sky, Wordmark } from "./components/Art";
import { useI18n, usePreview, type ErrorKey } from "./i18n";
import { PinPad } from "./components/PinPad";
import { ProfileForm } from "./components/ProfileForm";

type Props = { open: (slug: string, unlocked?: boolean) => void };

export function Welcome({ open }: { open: Props["open"] }) {
  const { t } = useI18n();
  const [step, setStep] = useState<"start" | "join" | "create">("start");
  if (step === "create")
    return <PinPad back={() => setStep("start")} unlock={(slug) => open(slug, true)} />;
  if (step === "join") return <Join open={open} back={() => setStep("start")} />;
  return (
    <main className="welcome">
      <Sky />
      <h1>
        <Wordmark />
      </h1>
      <Text className="tagline">
        {t.tagline} <span>{t.taglineEnd}</span>
      </Text>
      <div className="welcome-actions">
        <Button size="lg" onClick={() => setStep("create")}>
          <Icon name="plus" />
          {t.createHousehold}
        </Button>
        <Button size="lg" variant="outline" onClick={() => setStep("join")}>
          <Icon name="home" />
          {t.joinHousehold}
        </Button>
      </div>
    </main>
  );
}

export function parseInvite(input: string) {
  const text = input.trim().toLowerCase().replace(/\s+/g, "-");
  if (slugPattern.test(text)) return text;
  try {
    const url = new URL(text, location.origin);
    const slug = /^\/h\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    if (url.origin === location.origin && slug && slugPattern.test(slug)) return slug;
  } catch {
    /* Show the same field error for malformed URLs and names. */
  }
}

function Join({ open, back }: Props & { back: () => void }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  return (
    <main className="setup">
      <Dawn />
      <Heading level={1}>{t.joinHousehold}</Heading>
      <form
        className="join-form"
        onSubmit={(event) => {
          event.preventDefault();
          const slug = parseInvite(text);
          if (slug) open(slug);
          else setInvalid(true);
        }}
      >
        <Field
          label={t.householdLink}
          error={invalid ? t.errors.invalidLink : undefined}
          color="blue"
        >
          <Input
            placeholder="sleepy-peach-bunny"
            required
            value={text}
            onChange={(event) => {
              setText(event.currentTarget.value);
              setInvalid(false);
            }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={240}
          />
        </Field>
        <Button type="submit" size="lg" disabled={!text.trim()}>
          {t.continue} <Icon name="arrow-right" />
        </Button>
      </form>
      <Button variant="ghost" onClick={back}>
        <Icon name="arrow-left" /> {t.back}
      </Button>
    </main>
  );
}

export function Introduce({
  setup,
  slug,
  done,
  back,
}: {
  setup: Setup;
  slug: string;
  done: () => void;
  back: () => void;
}) {
  const { t } = useI18n();
  const preview = usePreview();
  const [draft, setDraft] = useState<Profile>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKey | "">("");
  const [forget, setForget] = useState<Logbook["me"]>();
  const [other, setOther] = useState(false);
  const saved = setup.remembered ?? [];
  const choosing = saved.length > 0 && !other;
  const [locked, setLocked] = useState(false);
  async function resume(person?: Logbook["me"], remove = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (person && (remove || !person.passkey))
        await rememberedProfile(slug, remove ? "forget" : "resume", person.id);
      else await passkey(slug, { action: "resume", id: person?.id });
      done();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setLocked(true);
      else setError(reason(error));
      setBusy(false);
      setForget(undefined);
    }
  }

  if (locked) return <PinPad slug={slug} back={back} unlock={() => setLocked(false)} />;
  return (
    <main className="setup introduce">
      <div className="setup-heading">
        <Heading level={1}>{t.who}</Heading>
        <Text>{slug}</Text>
      </div>
      {choosing ? (
        <div className="returning">
          {saved.map((person) => (
            <div className="saved-profile" key={person.id}>
              <Button
                className="resume"
                size="lg"
                disabled={busy}
                onClick={() => void resume(person)}
              >
                <Portrait avatar={person.avatar} />
                <span>{t.continueAs(person.name)}</span>
                {person.passkey && <Icon name="lock" />}
              </Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setForget(person)}>
                {saved.length === 1 ? t.forget : t.forgetName(person.name)}
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              setError("");
              preview(defaultLanguage);
              setOther(true);
            }}
          >
            <Icon name="plus" /> {t.someoneElse}
          </Button>
        </div>
      ) : (
        <>
          {setup.hasPasskeys && (
            <Button variant="outline" disabled={busy} onClick={() => void resume()}>
              <Icon name="lock" /> {t.useKey}
            </Button>
          )}
          <ProfileForm
            slug={slug}
            initial={draft}
            done={done}
            onExpired={(profile) => {
              setDraft(profile);
              setLocked(true);
            }}
          />
        </>
      )}
      <ErrorMessage message={error} />
      <Button
        variant="ghost"
        disabled={busy}
        onClick={() => {
          if (!other) return back();
          setError("");
          preview(undefined);
          setOther(false);
        }}
      >
        <Icon name="arrow-left" /> {t.back}
      </Button>
      {forget && (
        <Sheet title={t.forgetTitle} close={() => setForget(undefined)} busy={busy}>
          <Text>{t.forgetName(forget.name)}</Text>
          <Text>{forget.passkey ? t.signOutProtected : t.forgetHint}</Text>
          <div className="sheet-actions">
            <Button variant="outline" disabled={busy} onClick={() => setForget(undefined)}>
              {t.cancel}
            </Button>
            <Button color="red" loading={busy} onClick={() => void resume(forget, true)}>
              {t.forgetAction}
            </Button>
          </div>
        </Sheet>
      )}
    </main>
  );
}
