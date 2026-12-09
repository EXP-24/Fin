import { createContext, useContext, useEffect, useState } from "react";

// Two UI languages. Strings live next to their component as tr("Tiếng Việt", "English").
// The AI always answers in the language of the question, whatever is chosen here.
const LanguageContext = createContext({ lang: "VN", setLang: () => {}, tr: (vn) => vn });

const read = () => {
  try { return localStorage.getItem("lang") === "EN" ? "EN" : "VN"; } catch { return "VN"; }
};

export function LanguageProvider({ children }) {
  const [lang, setLang] = useState(read);

  useEffect(() => {
    try { localStorage.setItem("lang", lang); } catch { /* storage unavailable */ }
    document.documentElement.lang = lang === "EN" ? "en" : "vi";
  }, [lang]);

  const tr = (vn, en) => (lang === "EN" ? en : vn);
  return <LanguageContext.Provider value={{ lang, setLang, tr }}>{children}</LanguageContext.Provider>;
}

export const useLanguage = () => useContext(LanguageContext);
