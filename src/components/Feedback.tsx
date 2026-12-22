import { Button, Text } from "crayons.css";
import { useI18n, type ErrorKey } from "../i18n";
import { Dawn } from "./Art";

export function ErrorMessage({ message }: { message?: ErrorKey | "" }) {
  const { t } = useI18n();
  return message ? (
    <Text role="alert" className="error">
      {t.errors[message]}
    </Text>
  ) : null;
}

export function Waiting({
  error,
  retry,
  back,
}: {
  error?: ErrorKey | "";
  retry: () => void;
  back: () => void;
}) {
  const { t } = useI18n();
  return (
    <main className="setup">
      <Dawn />
      {error ? (
        <>
          <ErrorMessage message={error} />
          <Button onClick={retry}>{t.tryAgain}</Button>
          <Button variant="ghost" onClick={back}>
            {t.goBack}
          </Button>
        </>
      ) : (
        <Text role="status">{t.opening}</Text>
      )}
    </main>
  );
}
