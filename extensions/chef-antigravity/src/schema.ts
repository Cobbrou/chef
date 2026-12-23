import type { JsonValue } from "@earendil-works/pi-ai";
import { z } from "zod";

const kept = [
  "description",
  "format",
  "pattern",
  "nullable",
  "minimum",
  "maximum",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
] as const;

const Node = z.record(z.string(), z.json());

const Text = z.string();

const Texts = z.array(z.string());

const Nodes = z.array(z.json());

export interface GoogleSchema {
  readonly [key: string]:
    | JsonValue
    | GoogleSchema
    | ReadonlyArray<GoogleSchema>
    | Properties
    | undefined;
}

interface Properties {
  readonly [name: string]: GoogleSchema;
}

type Schema = z.infer<typeof Node>;

function typed(type: JsonValue | undefined): GoogleSchema {
  const single = Text.safeParse(type);

  if (single.success) return { type: single.data.toUpperCase() };

  const several = Texts.safeParse(type).data ?? [];
  const named = several.filter((name) => name !== "null");
  const nullable = named.length < several.length ? { nullable: true } : undefined;
  const [first, ...rest] = named;

  if (first === undefined) return {};

  return rest.length === 0
    ? { type: first.toUpperCase(), ...nullable }
    : { anyOf: named.map((name) => ({ type: name.toUpperCase() })), ...nullable };
}

function allowed(node: Schema): GoogleSchema {
  const constant = Text.safeParse(node.const);
  const values = constant.success ? [constant.data] : Texts.safeParse(node.enum).data;

  return values ? { enum: values } : {};
}

function nested(node: Schema): GoogleSchema {
  const properties = Node.safeParse(node.properties).data;
  const required = Texts.safeParse(node.required).data?.filter(
    (name) => properties !== undefined && Object.hasOwn(properties, name),
  );

  const choices = Nodes.safeParse(node.anyOf ?? node.oneOf).data;

  return {
    properties:
      properties &&
      Object.fromEntries(
        Object.entries(properties).map(([name, value]) => [name, googleSchema(value)]),
      ),
    required: required?.length ? required : undefined,
    items: Node.safeParse(node.items).success ? googleSchema(node.items) : undefined,
    anyOf: choices?.map(googleSchema) ?? typed(node.type).anyOf,
  };
}

export function googleSchema(schema: JsonValue | undefined): GoogleSchema {
  const node = Node.safeParse(schema).data;

  if (!node) return {};

  const plain = Object.fromEntries(
    kept.flatMap((key) => (node[key] === undefined ? [] : [[key, node[key]]])),
  );

  return { ...plain, ...typed(node.type), ...allowed(node), ...nested(node) };
}
