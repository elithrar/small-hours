import { Button, Field, Icon, Input } from "crayons.css";
import { useState } from "react";
import { NAME_LIMIT, type Profile } from "../../shared/model";
import { ApiError, profile, reason } from "../api";
import { newPortrait, PortraitPicker } from "./PortraitPicker";
import { ErrorMessage } from "./Feedback";

type Props = {
  slug: string;
  initial?: Profile;
  done: () => void;
  onExpired?: (draft: Profile) => void;
};

export function ProfileForm({ slug, initial, done, onExpired }: Props) {
  const [avatar, setAvatar] = useState(() => initial?.avatar ?? newPortrait());
  const [name, setName] = useState(initial?.name ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!name.trim() || busy) return;
    setBusy(true);
    const draft = { name: name.trim(), avatar };
    try {
      await profile(slug, draft);
      done();
    } catch (error) {
      if (onExpired && error instanceof ApiError && error.status === 401) return onExpired(draft);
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
      <PortraitPicker value={avatar} change={setAvatar} disabled={busy} />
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
        {initial && !onExpired ? "Save" : "Done"} <Icon name="check" />
      </Button>
    </form>
  );
}
