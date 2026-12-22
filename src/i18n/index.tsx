import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { defaultLanguage, type Language } from "../../shared/model";
import { localize } from "./locale";

export type { ErrorKey } from "./en";

const Context = createContext(localize(defaultLanguage));
const Preview = createContext<(language?: Language) => void>(() => {});

export const useI18n = () => useContext(Context);
export const usePreview = () => useContext(Preview);

export function I18n({
  saved = defaultLanguage,
  children,
}: {
  saved?: Language;
  children: ReactNode;
}) {
  const [draft, preview] = useState<Language>();
  const language = draft ?? saved;
  const locale = useMemo(() => localize(language), [language]);

  useLayoutEffect(() => {
    document.documentElement.lang = language;
    return () => {
      document.documentElement.lang = defaultLanguage;
    };
  }, [language]);

  return (
    <Context value={locale}>
      <Preview value={preview}>{children}</Preview>
    </Context>
  );
}
