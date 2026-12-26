import { createContext, useEffect, useLayoutEffect, useState } from "react";

export const ThemeContext = createContext(false);

const system = matchMedia("(prefers-color-scheme: dark)");
const scheme = document.querySelector<HTMLMetaElement>(
  'meta[name="color-scheme"]',
)!;

export function useTheme() {
  const [theme, setTheme] = useState(scheme.content);
  const [darkSystem, setDarkSystem] = useState(system.matches);
  const dark = theme === "light dark" ? darkSystem : theme === "dark";

  useEffect(() => {
    const sync = () => setDarkSystem(system.matches);
    const storage = (event: StorageEvent) => {
      if (event.key === "theme" || event.key === null)
        setTheme(event.newValue || "light dark");
    };
    system.addEventListener("change", sync);
    window.addEventListener("storage", storage);
    return () => {
      system.removeEventListener("change", sync);
      window.removeEventListener("storage", storage);
    };
  }, []);

  useLayoutEffect(() => {
    scheme.content = theme;
    document.documentElement.classList.toggle("dark", dark);
  }, [theme, dark]);
  function toggle() {
    const next = !dark === darkSystem ? null : dark ? "light" : "dark";
    setTheme(next ?? "light dark");
    try {
      if (next) localStorage.setItem("theme", next);
      else localStorage.removeItem("theme");
    } catch {
      /* The scheme can still be changed if storage is disabled. */
    }
  }
  return { dark, toggle };
}
