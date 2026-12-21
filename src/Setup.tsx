import { Button, Field, Heading, Icon, Input, Text } from "crayons.css";
import { useState } from "react";
import { slugPattern, type Profile } from "../shared/model";
import { Dawn, Sky, Wordmark } from "./components/Art";
import { PinPad } from "./components/PinPad";
import { ProfileForm } from "./components/ProfileForm";

type Props = { open: (slug: string, unlocked?: boolean) => void };

export function Welcome({ open }: { open: Props["open"] }) {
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
        A shared baby log for feeds, changes <span>&amp; little notes.</span>
      </Text>
      <div className="welcome-actions">
        <Button size="lg" onClick={() => setStep("create")}>
          <Icon name="plus" />
          Create a household
        </Button>
        <Button size="lg" variant="outline" onClick={() => setStep("join")}>
          <Icon name="home" />
          Join a household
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
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  return (
    <main className="setup">
      <Dawn />
      <Heading level={1}>Join a household</Heading>
      <form
        className="join-form"
        onSubmit={(event) => {
          event.preventDefault();
          const slug = parseInvite(text);
          if (slug) open(slug);
          else setError("Use a three-word name or a Small Hours link.");
        }}
      >
        <Field label="Household name or link" error={error} color="blue">
          <Input
            placeholder="sleepy-peach-bunny"
            required
            value={text}
            onChange={(event) => {
              setText(event.currentTarget.value);
              setError("");
            }}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={240}
          />
        </Field>
        <Button type="submit" size="lg" disabled={!text.trim()}>
          Continue <Icon name="arrow-right" />
        </Button>
      </form>
      <Button variant="ghost" onClick={back}>
        <Icon name="arrow-left" /> Back
      </Button>
    </main>
  );
}

export function Introduce({
  slug,
  done,
  back,
}: {
  slug: string;
  done: () => void;
  back: () => void;
}) {
  const [draft, setDraft] = useState<Profile>();
  const [locked, setLocked] = useState(false);
  if (locked) return <PinPad slug={slug} back={back} unlock={() => setLocked(false)} />;
  return (
    <main className="setup introduce">
      <div className="setup-heading">
        <Heading level={1}>Who’s logging?</Heading>
        <Text>{slug}</Text>
      </div>
      <ProfileForm
        slug={slug}
        initial={draft}
        done={done}
        onExpired={(profile) => {
          setDraft(profile);
          setLocked(true);
        }}
      />
      <Button variant="ghost" onClick={back}>
        <Icon name="arrow-left" /> Back
      </Button>
    </main>
  );
}
