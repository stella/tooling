// Astro template parser adapter for `@stll/oxlint-plugin/template-classes`.
// Requires the optional `@astrojs/compiler-rs` peer dependency.

import {
  lineNumberAt,
  scanTemplateFiles,
  type ScanTemplateFilesOptions,
  type TemplateClassValue,
  type TemplateFinding,
  type TemplateParseError,
  type TemplateParseOutput,
} from "./template-classes.ts";

type AstroParseResult = {
  ast?: unknown;
  diagnostics?: readonly {
    severity?: string;
    text?: string;
    labels?: readonly { line?: number }[];
  }[];
};

type AstroCompiler = {
  parse: (
    source: string,
    options?: { position?: boolean },
  ) => Promise<AstroParseResult>;
};

const loadAstroCompiler = async (): Promise<AstroCompiler> => {
  try {
    const mod =
      (await import("@astrojs/compiler-rs")) as unknown as AstroCompiler;
    if (typeof mod.parse !== "function") {
      throw new Error("missing parse export");
    }
    return mod;
  } catch (error) {
    throw new Error(
      "@stll/oxlint-plugin/template-classes/astro requires the optional peer dependency `@astrojs/compiler-rs`.",
      { cause: error },
    );
  }
};

const CLASS_ATTR_NAMES: ReadonlySet<string> = new Set([
  "class",
  "className",
  "class:list",
]);

const attrNameOf = (node: Record<string, unknown>): string | null => {
  if (node.type === "JSXIdentifier" && typeof node.name === "string") {
    return node.name;
  }
  if (node.type === "JSXNamespacedName") {
    const ns = node.namespace as Record<string, unknown> | undefined;
    const name = node.name as Record<string, unknown> | undefined;
    if (typeof ns?.name === "string" && typeof name?.name === "string") {
      return `${ns.name}:${name.name}`;
    }
  }
  return null;
};

const walkAstroNode = (
  node: unknown,
  source: string,
  values: TemplateClassValue[],
  errors: TemplateParseError[],
): void => {
  if (node === null || typeof node !== "object") {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      walkAstroNode(item, source, values, errors);
    }
    return;
  }
  const record = node as Record<string, unknown>;
  if (record.type === "JSXOpeningElement") {
    const tagName =
      record.name !== null && typeof record.name === "object"
        ? attrNameOf(record.name as Record<string, unknown>)
        : null;
    const attrs = Array.isArray(record.attributes) ? record.attributes : [];
    for (const rawAttr of attrs) {
      if (rawAttr === null || typeof rawAttr !== "object") {
        continue;
      }
      const attr = rawAttr as Record<string, unknown>;
      if (
        attr.type !== "JSXAttribute" ||
        attr.name === null ||
        typeof attr.name !== "object"
      ) {
        continue;
      }
      const name = attrNameOf(attr.name as Record<string, unknown>);
      const val =
        attr.value !== null && typeof attr.value === "object"
          ? (attr.value as Record<string, unknown>)
          : null;

      // Reject `<style lang="scss">` (and other non-CSS preprocessors) that
      // Stylelint + postcss-html would otherwise silently skip.
      if (tagName === "style" && name === "lang" && val?.type === "Literal") {
        const lang =
          typeof val.value === "string" ? val.value.trim().toLowerCase() : "";
        if (lang !== "" && lang !== "css") {
          const start = typeof val.start === "number" ? val.start : 0;
          errors.push({
            line: lineNumberAt(source, start),
            message: `Unsupported <style lang="${lang}">: only plain CSS is supported by this adapter.`,
          });
        }
        continue;
      }

      if (name === null || !CLASS_ATTR_NAMES.has(name) || val === null) {
        continue;
      }
      if (val.type === "Literal" && typeof val.value === "string") {
        const start = typeof val.start === "number" ? val.start : 0;
        // Skip opening quote when present in source.
        const offset =
          source.charAt(start) === '"' || source.charAt(start) === "'"
            ? start + 1
            : start;
        values.push({ kind: "text", text: val.value, offset });
      } else if (
        val.type === "JSXExpressionContainer" &&
        val.expression !== null &&
        typeof val.expression === "object"
      ) {
        const expr = val.expression as Record<string, unknown>;
        // A bare identifier (including Astro's `<b {class} />` shorthand) has
        // no static class strings to inspect.
        if (expr.type === "Identifier") {
          continue;
        }
        const start = typeof expr.start === "number" ? expr.start : 0;
        const end = typeof expr.end === "number" ? expr.end : start;
        values.push({
          kind: "expression",
          text: source.slice(start, end),
          offset: start,
        });
      }
    }
  }
  for (const [key, child] of Object.entries(record)) {
    if (
      key === "frontmatter" ||
      key === "start" ||
      key === "end" ||
      key === "type"
    ) {
      continue;
    }
    walkAstroNode(child, source, values, errors);
  }
};

/** Parse one `.astro` file using `@astrojs/compiler-rs`. */
export const parseAstroTemplate = async (
  source: string,
): Promise<TemplateParseOutput> => {
  const compiler = await loadAstroCompiler();
  const parsed = await compiler.parse(source, { position: true });
  const errors: TemplateParseError[] = [];
  for (const diagnostic of parsed.diagnostics ?? []) {
    if (diagnostic.severity === "error") {
      errors.push({
        line: diagnostic.labels?.[0]?.line ?? 1,
        message: diagnostic.text ?? "Astro parse error",
      });
    }
  }
  const values: TemplateClassValue[] = [];
  if (parsed.ast !== undefined) {
    walkAstroNode(parsed.ast, source, values, errors);
  }
  return { values, errors };
};

export type ScanAstroFilesOptions = Omit<ScanTemplateFilesOptions, "parseFile">;

/** Scan `.astro` files from disk using `@astrojs/compiler-rs`. */
export const scanAstroFiles = (
  options: ScanAstroFilesOptions,
): Promise<TemplateFinding[]> =>
  scanTemplateFiles({ ...options, parseFile: parseAstroTemplate });
