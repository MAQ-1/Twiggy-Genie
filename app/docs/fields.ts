import type { Tool } from "../../server/tool-list";

type Schema = {
  type?: string; enum?: string[]; const?: string; format?: string; pattern?: string; description?: string;
  properties?: Record<string, Schema>; required?: string[]; items?: Schema; oneOf?: Schema[]; anyOf?: Schema[];
  minimum?: number; maximum?: number; exclusiveMinimum?: number; maxItems?: number; maxLength?: number; default?: unknown;
};
export type Field = { name: string; type: string; required: boolean; about: string };

function typeOf(schema: Schema): string {
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum) return "choice";
  if (schema.type === "array") return "list of " + (schema.items ? typeOf(schema.items) : "values");
  return schema.format === "uuid" ? "UUID" : (schema.type ?? "object");
}
function about(schema: Schema) {
  const { minimum: low, exclusiveMinimum: above, maximum: high, maxItems, maxLength } = schema;
  const choices = schema.enum ?? schema.items?.enum;
  const least = low ?? (above === undefined ? undefined : above + 1);
  // JSON Schema states the largest safe integer when there is no real maximum.
  const most = high === Number.MAX_SAFE_INTEGER ? undefined : high;
  return [
    schema.description?.replace(/[.]?$/, "."),
    choices && "One of: " + choices.join(", ") + ".",
    least !== undefined && most !== undefined ? least + " to " + most + "." : least !== undefined ? least + " or more." : "",
    maxItems && "Up to " + maxItems + " entries.",
    maxLength && "Up to " + maxLength + " characters.",
    schema.default !== undefined && "Default " + JSON.stringify(schema.default) + ".",
  ].filter(Boolean).join(" ");
}

// One row per field, with nested fields written as restrictions.diet or edit.lines[].dishId.
function rows(schema: Schema, prefix = ""): Field[] {
  return Object.entries(schema.properties ?? {}).flatMap(([key, field]) => {
    const name = prefix + key;
    const row = { name, type: typeOf(field), required: !!schema.required?.includes(key), about: about(field) };
    const variants = field.oneOf ?? field.anyOf;
    if (variants)
      return [{ ...row, type: "one of the forms below" }, ...variants.map((variant) => {
        const operation = variant.properties?.operation?.const ?? "";
        const others = rows(variant).filter((inner) => inner.name !== "operation" && inner.name !== "revision");
        return { name: name + " · " + operation, type: "object", required: false,
          about: "Send operation " + JSON.stringify(operation) + " with " +
            others.map((inner) => inner.name + (inner.required ? "" : " (optional)")).join(", ") + ". revision is optional." };
      })];
    const inner = field.type === "array" ? field.items : field;
    return [row, ...(inner?.properties ? rows(inner, name + (field.type === "array" ? "[]." : ".")) : [])];
  });
}
export const inputs = (tool: Tool) => rows(tool.inputSchema as Schema);

// The names of the fields a successful call can return.
export function outputs(tool: Tool) {
  const flat = (schema: Schema): string[] =>
    [...Object.keys(schema.properties ?? {}), ...(schema.oneOf ?? schema.anyOf ?? []).flatMap(flat)];
  const result = (tool.outputSchema as Schema).properties?.result;
  const [success] = result?.anyOf ?? result?.oneOf ?? [];
  return success ? [...new Set(flat(success))] : [];
}

export function behaviour({ annotations, inputSchema }: Tool) {
  const saves = "restrictions" in ((inputSchema as Schema).properties ?? {}) && !annotations.destructiveHint;
  return [
    annotations.readOnlyHint ? "Read-only" : saves ? "Reads, and saves food rules you send" : "Changes data",
    ...(annotations.destructiveHint ? ["Assistants may ask you first"] : []),
    ...(annotations.idempotentHint ? ["Safe to repeat"] : []),
  ];
}
