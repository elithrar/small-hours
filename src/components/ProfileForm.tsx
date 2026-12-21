import { Button, Field, Icon, IconButton, Input } from "crayons.css";
import { useState } from "react";
import { AVATARS, NAME_LIMIT, type Profile } from "../../shared/model";
import { profile, reason } from "../api";
import { Portrait } from "./Art";
import { ErrorMessage } from "./Feedback";

type Props = {
  slug: string;
  initial?: Profile;
  done: () => void;
};

export function ProfileForm({ slug, initial, done }: Props) {
  const [avatar, setAvatar] = useState(
    () => initial?.avatar ?? Math.floor(Math.random() * AVATARS),
  );
  const [name, setName] = useState(initial?.name ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await profile(slug, { name: name.trim(), avatar });
      done();
    } catch (error) {
      setError(reason(error));
      setBusy(false);
    }
  }

  return (
    <form
      className="profile-form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div className="portraits" role="group" aria-label="Choose a portrait">
        <IconButton
          icon="chevron-left"
          aria-label="Previous portrait"
          variant="outline"
          onClick={() => setAvatar((avatar + AVATARS - 1) % AVATARS)}
        />
        <Button
          variant="ghost"
          className="face-button"
          onClick={() =>
            setAvatar((avatar + 1 + Math.floor(Math.random() * (AVATARS - 1))) % AVATARS)
          }
          aria-label="Shuffle portrait"
        >
          <Portrait avatar={avatar} />
        </Button>
        <IconButton
          icon="chevron-right"
          aria-label="Next portrait"
          variant="outline"
          onClick={() => setAvatar((avatar + 1) % AVATARS)}
        />
        <span className="cr-sr-only" role="status">
          Portrait {avatar + 1} of {AVATARS}
        </span>
      </div>
      <Field label="Your name" color="blue">
        <Input
          type="text"
          name="name"
          placeholder="First name or nickname"
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          maxLength={NAME_LIMIT}
          autoComplete="given-name"
          autoCapitalize="words"
          required
          disabled={busy}
        />
      </Field>
      <ErrorMessage message={error} />
      <Button type="submit" size="lg" loading={busy} disabled={!name.trim()}>
        {initial ? "Save" : "Done"} <Icon name="check" />
      </Button>
    </form>
  );
}
