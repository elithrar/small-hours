import { AvatarBuilder, Button, Icon } from "crayons.css";
import { useState } from "react";
import { avatarSchema, type Avatar } from "../../shared/avatar";
import { useI18n } from "../i18n";
import { Portrait } from "./Art";
import { Sheet } from "./Sheet";

function pick<const T extends string>(options: readonly [T, ...T[]]): T {
  return options[Math.floor(Math.random() * options.length)] ?? options[0];
}

// Start with a friendly face so customizing is always optional.
export function newPortrait(): Avatar {
  const traits = avatarSchema.entries;
  return {
    face: pick(traits.face.options),
    skinTone: pick(traits.skinTone.options),
    cheeks: pick(["blush", "freckles", "rosy", "none"]),
    hair: pick(traits.hair.options),
    hairColor: pick(["black", "softBlack", "espresso", "chestnut", "ginger", "blond", "silver"]),
    beard: Math.random() < 0.2 ? pick(traits.beard.options) : "none",
    eyes: pick(["bright", "dots", "happy", "wink"]),
    brows: pick(traits.brows.wrapped.options),
    nose: pick(traits.nose.options),
    mouth: pick(["grin", "smile", "smirk"]),
    glasses: Math.random() < 0.25 ? pick(["round", "square", "cat"]) : "none",
    shirt: pick(traits.shirt.options),
    background: pick(["blue", "teal", "yellow", "pink", "orange", "purple", "green"]),
  };
}

type Props = { value: Avatar; change: (value: Avatar) => void; disabled: boolean };

export function PortraitPicker({ value, change, disabled }: Props) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Avatar>();
  return (
    <div className="portraits" role="group" aria-label={t.yourPortrait}>
      <Button
        variant="ghost"
        className="face-button"
        onClick={() => setDraft(value)}
        aria-label={t.editPortrait}
        disabled={disabled}
      >
        <Portrait avatar={value} />
      </Button>
      <div className="portrait-actions">
        <Button
          variant="outline"
          size="sm"
          onClick={() => change(newPortrait())}
          disabled={disabled}
        >
          <Icon name="shuffle" /> {t.shuffle}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setDraft(value)} disabled={disabled}>
          <Icon name="pencil" /> {t.customize}
        </Button>
      </div>
      {draft && (
        <Sheet title={t.yourPortrait} className="portrait-editor" close={() => setDraft(undefined)}>
          <AvatarBuilder lang="en" value={draft} onValueChange={setDraft} color="yellow" />
          <div className="save-actions">
            <Button
              onClick={() => {
                change(draft);
                setDraft(undefined);
              }}
              type="button"
              size="lg"
            >
              <Icon name="check" /> {t.usePortrait}
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
