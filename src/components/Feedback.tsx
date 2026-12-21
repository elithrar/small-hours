import { Button, Text } from "crayons.css";
import { Dawn } from "./Art";

export function ErrorMessage({ message }: { message?: string }) {
  return message ? (
    <Text role="alert" className="error">
      {message}
    </Text>
  ) : null;
}

export function Waiting({
  error,
  retry,
  back,
}: {
  error?: string;
  retry: () => void;
  back: () => void;
}) {
  return (
    <main className="setup">
      <Dawn />
      {error ? (
        <>
          <ErrorMessage message={error} />
          <Button onClick={retry}>Try again</Button>
          <Button variant="ghost" onClick={back}>
            Go back
          </Button>
        </>
      ) : (
        <Text role="status">Opening your household…</Text>
      )}
    </main>
  );
}
