import "server-only";

type JsonSchema = Record<string, unknown>;

function record(value: unknown): JsonSchema {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonSchema : {};
}

function typeMatches(value: unknown, type: string): boolean {
  if (type === "null") return value === null;
  if (type === "array") return Array.isArray(value);
  if (type === "object") return Boolean(value && typeof value === "object" && !Array.isArray(value));
  if (type === "integer") return typeof value === "number" && Number.isInteger(value);
  return typeof value === type;
}

function validateValue(value: unknown, schema: JsonSchema, path: string): void {
  const allowedTypes = Array.isArray(schema.type)
    ? schema.type.filter((item): item is string => typeof item === "string")
    : typeof schema.type === "string" ? [schema.type] : [];
  if (allowedTypes.length && !allowedTypes.some((type) => typeMatches(value, type))) {
    throw new Error(`${path} must be ${allowedTypes.join(" or ")}`);
  }

  if (Array.isArray(schema.enum) && !schema.enum.some((item) => Object.is(item, value))) {
    throw new Error(`${path} must match an allowed value`);
  }

  if (typeof value === "string") {
    if (typeof schema.minLength === "number" && value.length < schema.minLength) throw new Error(`${path} is too short`);
    if (typeof schema.maxLength === "number" && value.length > schema.maxLength) throw new Error(`${path} is too long`);
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`${path} must be finite`);
    if (typeof schema.minimum === "number" && value < schema.minimum) throw new Error(`${path} is below minimum`);
    if (typeof schema.maximum === "number" && value > schema.maximum) throw new Error(`${path} exceeds maximum`);
  }

  if (Array.isArray(value)) {
    if (typeof schema.minItems === "number" && value.length < schema.minItems) throw new Error(`${path} has too few items`);
    if (typeof schema.maxItems === "number" && value.length > schema.maxItems) throw new Error(`${path} has too many items`);
    const itemSchema = record(schema.items);
    if (Object.keys(itemSchema).length) value.forEach((item, index) => validateValue(item, itemSchema, `${path}[${index}]`));
  }

  if (value && typeof value === "object" && !Array.isArray(value)) {
    const objectValue = value as Record<string, unknown>;
    const properties = record(schema.properties);
    const required = new Set(Array.isArray(schema.required) ? schema.required.filter((item): item is string => typeof item === "string") : []);
    for (const key of required) {
      if (!(key in objectValue)) throw new Error(`${path}.${key} is required`);
    }
    if (schema.additionalProperties === false) {
      const unknown = Object.keys(objectValue).find((key) => !(key in properties));
      if (unknown) throw new Error(`${path}.${unknown} is not allowed`);
    }
    for (const [key, propertySchema] of Object.entries(properties)) {
      if (key in objectValue) validateValue(objectValue[key], record(propertySchema), `${path}.${key}`);
    }
  }
}

export function parseStructuredAiResponse<T>(text: string, schema: JsonSchema): T {
  const unfenced = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  if (!unfenced) throw new Error("AI response is empty");
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced);
  } catch {
    throw new Error("AI response is not valid JSON");
  }
  validateValue(parsed, schema, "$response");
  return parsed as T;
}

export function isStrictJsonSchema(schema: JsonSchema): boolean {
  const type = schema.type;
  if (type === "array") return isStrictJsonSchema(record(schema.items));
  if (type !== "object") return true;
  const properties = record(schema.properties);
  const required = new Set(Array.isArray(schema.required) ? schema.required.filter((item): item is string => typeof item === "string") : []);
  if (schema.additionalProperties !== false || Object.keys(properties).some((key) => !required.has(key))) return false;
  return Object.values(properties).every((property) => isStrictJsonSchema(record(property)));
}
