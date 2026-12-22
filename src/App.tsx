import { useCallback, useEffect, useRef, useState } from "react";
import { slugPattern, type HouseholdState } from "../shared/model";
import { I18n, type ErrorKey } from "./i18n";
import { ApiError, reason, snapshot } from "./api";
import { Introduce, Welcome } from "./Setup";
import { PinPad } from "./components/PinPad";
import { Waiting } from "./components/Feedback";
import { Journal } from "./Journal";
import { useLive } from "./useLive";

type Route = { slug: string; unlocked?: boolean };

function initial(): Route {
  const link = /^\/h\/([^/]+)\/?$/.exec(location.pathname)?.[1];
  const last = /(?:^|;\s*)(?:__Host-|dev-)sh-last=([^;]+)/.exec(document.cookie)?.[1];
  const slug = link || (location.pathname === "/" ? last : "");
  return { slug: slug && slugPattern.test(slug) ? slug : "" };
}

export function App() {
  const [route, setRoute] = useState(initial);
  const { slug } = route;
  function open(slug: string, unlocked = false) {
    setRoute({ slug, unlocked });
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const path = slug ? "/h/" + slug : "/";
    if (location.pathname !== path || location.search || location.hash) {
      history.replaceState(null, "", path);
    }
  }, [slug]);

  if (!slug) return <Welcome open={open} />;
  return <Household key={slug} route={route} back={() => open("")} />;
}

function Household({ route: { slug, unlocked }, back }: { route: Route; back: () => void }) {
  const [state, setState] = useState<HouseholdState | { state: "locked" } | null>(
    unlocked ? { state: "profile" } : null,
  );
  const [error, setError] = useState<ErrorKey | "">("");
  const day = useRef<string | undefined>(undefined);
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++seq.current;
    try {
      const next = await snapshot(slug, day.current);
      if (id !== seq.current) return;
      if (next.state === "ready" && next.end === next.today) day.current = undefined;
      setError("");
      setState(next);
    } catch (error) {
      if (id !== seq.current) return;
      if (error instanceof ApiError && error.status === 401) {
        setState({ state: "locked" });
        setError("");
      } else setError(reason(error));
    }
  }, [slug]);

  // After an offline launch there is no live socket yet. Some browsers
  // restore navigator.onLine without firing "online" in the new document.
  useEffect(() => {
    if (state !== null || !error) return;
    let delay = 1_500;
    let timer = window.setTimeout(retry, delay);
    let active = true;
    let busy = false;
    async function retry() {
      if (busy || document.hidden) return;
      clearTimeout(timer);
      if (navigator.onLine) {
        busy = true;
        await refresh();
        busy = false;
        delay = Math.min(delay * 2, 30_000);
      }
      if (active) timer = window.setTimeout(retry, delay);
    }
    document.addEventListener("visibilitychange", retry);
    window.addEventListener("online", retry);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", retry);
      window.removeEventListener("online", retry);
    };
  }, [state, error, refresh]);

  const ready = state?.state === "ready";
  useLive(slug, ready, refresh);
  useEffect(() => {
    if (!unlocked) void refresh();
    return () => {
      seq.current++;
    };
  }, [refresh, unlocked]);

  function go(date?: string) {
    day.current = date;
    void refresh();
  }

  function loadHome() {
    setState(null);
    go();
  }

  function signedOut(remember: boolean) {
    // A delayed response or offline retry must never restore the old log.
    seq.current++;
    day.current = undefined;
    setError("");
    if (remember) setState({ state: "locked" });
    else back();
  }

  if (!state) return <Waiting error={error} retry={refresh} back={back} />;
  if (state.state === "locked") return <PinPad slug={slug} back={back} unlock={loadHome} />;
  if (state.state === "profile")
    return (
      <I18n
        key="setup"
        saved={state.remembered?.length === 1 ? state.remembered[0]?.language : undefined}
      >
        <Introduce setup={state} slug={slug} back={back} done={loadHome} />
      </I18n>
    );
  return (
    <I18n key={state.me.id} saved={state.me.language}>
      <Journal
        slug={slug}
        log={state}
        go={go}
        refresh={refresh}
        error={error}
        signedOut={signedOut}
      />
    </I18n>
  );
}
