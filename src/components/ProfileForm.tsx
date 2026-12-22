import { Button, Field, Icon, Input, SegmentedControl } from "crayons.css";
import { useState } from "react";
import { languageSchema, NAME_LIMIT, type Language, type Profile } from "../../shared/model";
import { ApiError, profile, reason } from "../api";
import { newPortrait, PortraitPicker } from "./PortraitPicker";
import { useI18n, usePreview, type ErrorKey } from "../i18n";
import { ErrorMessage } from "./Feedback";

const names: Record<Language, string> = {
  en: "English",
  es: "Español",
  fr: "Français",
  ru: "Русский",
};
const languages = languageSchema.options.map((value) => ({
  value,
  label: <span lang={value}>{names[value]}</span>,
}));

type Props = {
  slug: string;
  initial?: Profile & { id?: string };
  done: () => void;
  onExpired?: (draft: Profile) => void;
};

export function ProfileForm({ slug, initial, done, onExpired }: Props) {
  const { language, t } = useI18n();
  const preview = usePreview();
  const [avatar, setAvatar] = useState(() => initial?.avatar ?? newPortrait());
  const [name, setName] = useState(initial?.name ?? "");
  const [error, setError] = useState<ErrorKey | "">("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!name.trim() || busy) return;
    setBusy(true);
    const draft = { name: name.trim(), avatar, language };
    try {
      await profile(slug, draft, initial?.id);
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
      <Field label={t.yourName} color="blue">
        <Input
          type="text"
          name="name"
          placeholder={t.nickname}
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
          maxLength={NAME_LIMIT}
          autoComplete="given-name"
          autoCapitalize="words"
          required
          disabled={busy}
        />
      </Field>
      <div className="language-picker">
        <span className="cr-label" aria-hidden="true">
          {t.language}
        </span>
        <SegmentedControl
          aria-label={t.language}
          options={languages}
          value={language}
          onValueChange={preview}
          disabled={busy}
          sketchIn
        />
      </div>
      <ErrorMessage message={error} />
      <Button type="submit" size="lg" loading={busy} disabled={!name.trim()}>
        {initial?.id ? t.save : t.done} <Icon name="check" />
      </Button>
    </form>
  );
}
