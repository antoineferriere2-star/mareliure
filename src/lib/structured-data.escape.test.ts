import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { jsonLdScript } from "./structured-data";

const HOSTILE = "Atelier </script><script>alert(1)</script> <!-- fin";

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : [];
  });
}

describe("données structurées", () => {
  it("un texte saisi ne peut pas sortir de sa balise script", () => {
    const { type, children } = jsonLdScript({ description: HOSTILE });
    const html = renderToStaticMarkup(createElement("script", { type, dangerouslySetInnerHTML: { __html: children } }));
    expect(html.match(/<\/script/gi)).toHaveLength(1);
    expect(children).not.toContain("<");
  });

  it("le lecteur retrouve le texte exact", () => {
    expect(JSON.parse(jsonLdScript({ description: HOSTILE }).children)).toEqual({ description: HOSTILE });
  });

  it("aucune page n'écrit ses données structurées sans passer par jsonLdScript", () => {
    const direct = sources(join(process.cwd(), "src"))
      .filter((file) => !file.endsWith("structured-data.ts"))
      .filter((file) => readFileSync(file, "utf8").includes("application/ld+json"));
    expect(direct).toEqual([]);
  });
});
