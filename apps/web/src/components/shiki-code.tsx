"use client";

import { useEffect, useState } from "react";

type Grammar = "json" | "bash" | "http";
type Theme = "github-dark-default" | "github-light-default";

interface ShikiHighlighter {
  codeToHtml(
    code: string,
    options: { lang: Grammar; theme: Theme },
  ): string;
}

const highlighters = new Map<Grammar, Promise<ShikiHighlighter>>();

function getHighlighter(lang: Grammar): Promise<ShikiHighlighter> {
  let highlighter = highlighters.get(lang);
  if (!highlighter) {
    highlighter = import("shiki").then((shiki) =>
      shiki.createHighlighter({
        themes: ["github-dark-default", "github-light-default"],
        langs: [lang],
      }),
    );
    highlighters.set(lang, highlighter);
  }
  return highlighter;
}

export function ShikiCode({
  code,
  lang,
  theme,
}: {
  code: string;
  lang: Grammar;
  theme: "dark" | "light";
}) {
  const [html, setHtml] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getHighlighter(lang)
      .then((highlighter) =>
        highlighter.codeToHtml(code, {
          lang,
          theme: theme === "dark" ? "github-dark-default" : "github-light-default",
        }),
      )
      .then((result) => {
        if (active) {
          setHtml(result);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        console.error("Shiki could not highlight the inspector content.", cause);
        if (active) setError("Syntax highlighting is unavailable.");
      });
    return () => {
      active = false;
    };
  }, [code, lang, theme]);

  if (error) return <pre className="code-block">{code}</pre>;
  if (!html) return <pre className="code-block">{code}</pre>;
  return <div className="shiki-block" dangerouslySetInnerHTML={{ __html: html }} />;
}
