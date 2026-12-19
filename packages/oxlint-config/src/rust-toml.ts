export const parseRustToml = (text: string) => {
  const document = Bun.TOML.parse(text);
  if (!isTable(document)) throw new Error("expected a TOML table");
  return document;
};

const isTable = (value: object): value is Record<string, unknown> =>
  !Array.isArray(value);
