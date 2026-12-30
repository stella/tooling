// Vue SFC template parser adapter for `@stll/oxlint-plugin/template-classes`.
// Requires the optional `@vue/compiler-sfc` peer dependency.

import {
  scanTemplateFiles,
  type ScanTemplateFilesOptions,
  type TemplateClassValue,
  type TemplateFinding,
  type TemplateParseError,
  type TemplateParseOutput,
} from "./template-classes.ts";

type VueSfcParseResult = {
  descriptor: {
    template?: {
      ast?: unknown;
      lang?: string;
      src?: string;
      loc?: { start?: { line?: number } };
    } | null;
    styles?: readonly {
      lang?: string;
      loc?: { start?: { line?: number } };
    }[];
  };
  errors: readonly {
    message?: string;
    loc?: { start?: { line?: number } };
  }[];
};

type VueSfcCompiler = {
  parse: (source: string, options?: { filename?: string }) => VueSfcParseResult;
};

const loadVueCompiler = async (): Promise<VueSfcCompiler> => {
  try {
    const mod =
      (await import("@vue/compiler-sfc")) as unknown as VueSfcCompiler;
    if (typeof mod.parse !== "function") {
      throw new Error("missing parse export");
    }
    return mod;
  } catch (error) {
    throw new Error(
      "@stll/oxlint-plugin/template-classes/vue requires the optional peer dependency `@vue/compiler-sfc`.",
      { cause: error },
    );
  }
};

// Vue compiler-core NodeTypes: ELEMENT = 1, ATTRIBUTE = 6, DIRECTIVE = 7.
const VUE_ELEMENT = 1;
const VUE_ATTRIBUTE = 6;
const VUE_DIRECTIVE = 7;

const walkVueNode = (
  node: unknown,
  source: string,
  values: TemplateClassValue[],
): void => {
  if (node === null || typeof node !== "object") {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      walkVueNode(item, source, values);
    }
    return;
  }
  const record = node as Record<string, unknown>;
  if (record.type === VUE_ELEMENT && Array.isArray(record.props)) {
    for (const rawProp of record.props) {
      if (rawProp === null || typeof rawProp !== "object") {
        continue;
      }
      const prop = rawProp as Record<string, unknown>;
      if (
        prop.type === VUE_ATTRIBUTE &&
        prop.name === "class" &&
        prop.value !== null &&
        typeof prop.value === "object"
      ) {
        const val = prop.value as {
          content?: unknown;
          loc?: { start?: { offset?: number }; end?: { offset?: number } };
        };
        if (typeof val.content === "string") {
          const start = val.loc?.start?.offset ?? 0;
          const end = val.loc?.end?.offset;
          const quoted =
            source.charAt(start) === '"' || source.charAt(start) === "'";
          // Skip the opening quote so multiline class values report exact lines.
          const offset = quoted ? start + 1 : start;
          // Vue collapses whitespace in `val.content`; prefer the raw slice
          // when it contains no HTML entities so multiline offsets stay exact.
          const raw =
            typeof end === "number" && end >= offset
              ? source.slice(offset, quoted ? Math.max(offset, end - 1) : end)
              : undefined;
          const text =
            raw !== undefined && !raw.includes("&") ? raw : val.content;
          values.push({
            kind: "text",
            text,
            offset,
          });
        }
      } else if (
        prop.type === VUE_DIRECTIVE &&
        prop.name === "bind" &&
        prop.arg !== null &&
        typeof prop.arg === "object" &&
        prop.exp !== null &&
        typeof prop.exp === "object"
      ) {
        const arg = prop.arg as { content?: unknown };
        const exp = prop.exp as {
          content?: unknown;
          loc?: { start?: { offset?: number } };
        };
        if (arg.content === "class" && typeof exp.content === "string") {
          // Vue decodes HTML entities (e.g. `&amp;`) in `exp.content`; we anchor
          // at the attribute's start offset without per-character entity mapping.
          values.push({
            kind: "expression",
            text: exp.content,
            offset: exp.loc?.start?.offset ?? 0,
          });
        }
      }
    }
  }
  if (Array.isArray(record.children)) {
    walkVueNode(record.children, source, values);
  }
};

/** Parse one `.vue` SFC file using `@vue/compiler-sfc`. */
export const parseVueTemplate = async (
  source: string,
  file = "component.vue",
): Promise<TemplateParseOutput> => {
  const compiler = await loadVueCompiler();
  const parsed = compiler.parse(source, { filename: file });
  const errors: TemplateParseError[] = parsed.errors.map((err) => ({
    line: err.loc?.start?.line ?? 1,
    message: err.message ?? "Vue SFC parse error",
  }));

  for (const style of parsed.descriptor.styles ?? []) {
    const lang = style.lang?.trim().toLowerCase() ?? "";
    if (lang !== "" && lang !== "css") {
      errors.push({
        line: style.loc?.start?.line ?? 1,
        message: `Unsupported <style lang="${lang}">: only plain CSS is supported by this adapter.`,
      });
    }
  }

  const template = parsed.descriptor.template;
  if (template !== null && template !== undefined) {
    const lang = template.lang?.trim().toLowerCase() ?? "";
    if (lang !== "" && lang !== "html") {
      errors.push({
        line: template.loc?.start?.line ?? 1,
        message: `Unsupported <template lang="${lang}">: plain HTML template is required.`,
      });
    }
    if (typeof template.src === "string" && template.src.trim() !== "") {
      errors.push({
        line: template.loc?.start?.line ?? 1,
        message: `Unsupported <template src="${template.src}">: external template files are not scanned.`,
      });
    }
  }

  const values: TemplateClassValue[] = [];
  if (template?.ast !== undefined) {
    walkVueNode(template.ast, source, values);
  }
  return { values, errors };
};

export type ScanVueFilesOptions = Omit<ScanTemplateFilesOptions, "parseFile">;

/** Scan `.vue` files from disk using `@vue/compiler-sfc`. */
export const scanVueFiles = (
  options: ScanVueFilesOptions,
): Promise<TemplateFinding[]> =>
  scanTemplateFiles({ ...options, parseFile: parseVueTemplate });
