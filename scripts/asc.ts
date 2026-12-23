// @file: asc.ts
// @desc: authenticate and transfer Apple media
import { createHash, sign } from "node:crypto";
import { readFileSync } from "node:fs";

const origin = "https://api.appstoreconnect.apple.com";
export type Link = { type: string; id: string };
export type Resource<A = Record<string, unknown>> = Link & {
  attributes: A;
  relationships?: Record<string, { data?: Link | Link[] | null }>;
};
type Document<A> = { data: Resource<A> | Resource<A>[] | null; links?: { next?: string | null } };
type Operation = {
  url: string;
  method: string;
  requestHeaders: { name: string; value: string }[];
  offset: number;
  length: number;
};
export type Media = {
  fileName: string;
  fileSize: number;
  category: string;
  state: string;
  specId?: string;
  uploadOperations?: Operation[];
};

function token() {
  const env = process.env;
  const kid = env.APP_STORE_CONNECT_API_KEY_ID ?? env.APP_STORE_CONNECT_API_KEY;
  const iss = env.APP_STORE_CONNECT_API_ISSUER_ID ?? env.APP_STORE_CONNECT_API_ISSUER;
  const path = env.APP_STORE_CONNECT_API_KEY_PATH ?? env.APP_STORE_CONNECT_API_P8_PATH;
  if (!kid || !iss || !path)
    throw new Error("Missing App Store Connect key ID, issuer ID or private key path");
  const encode = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const iat = Math.floor(Date.now() / 1000);
  const message =
    encode({ alg: "ES256", kid, typ: "JWT" }) +
    "." +
    encode({ iss, iat, exp: iat + 600, aud: "appstoreconnect-v1" });
  const signature = sign("sha256", Buffer.from(message), {
    key: readFileSync(path),
    dsaEncoding: "ieee-p1363",
  });
  return message + "." + signature.toString("base64url");
}

export async function request<A = Record<string, unknown>>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<Document<A>> {
  const url = new URL(path, origin);
  if (url.origin !== origin || !url.pathname.startsWith("/v1/"))
    throw new Error("Invalid ASC resource path");
  const response = await fetch(url, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(45000),
    headers: { Authorization: "Bearer " + token(), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const raw = await response.text();
    let reason = "Inspect the current resource before retrying";
    if (raw.trim().startsWith("{")) {
      const parsed = JSON.parse(raw) as { errors?: { code: string; title: string }[] };
      const error = parsed.errors?.[0];
      if (error) reason = error.code + " " + error.title.replace(/https?:\/\/\S+/g, "[redacted]");
    }
    throw new Error([method, url.pathname, response.status, reason].join(" "));
  }
  return response.status === 204 ? { data: null } : ((await response.json()) as Document<A>);
}
export async function one<A = Record<string, unknown>>(path: string) {
  const { data } = await request<A>("GET", path);
  if (!data || Array.isArray(data)) throw new Error("Expected one ASC resource at " + path);
  return data;
}
export async function list<A = Record<string, unknown>>(path: string) {
  const out: Resource<A>[] = [];
  const seen = new Set<string>();
  let next: string | null | undefined = path;
  while (next) {
    if (seen.has(next) || seen.size >= 100) throw new Error("Unexpected pagination at " + path);
    seen.add(next);
    const doc: Document<A> = await request<A>("GET", next);
    if (!Array.isArray(doc.data)) throw new Error("Expected a collection at " + path);
    out.push(...doc.data);
    next = doc.links?.next;
  }
  return out;
}
export const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
export async function transfer(
  library: Link,
  kind: "Images" | "Videos",
  local: { path: string; hash: string; name: string; size: number; category: string },
) {
  const bytes = await Bun.file(local.path).bytes();
  if (digest(bytes) !== local.hash) throw new Error("File changed after check: " + local.name);
  const type = "appAssetLibrary" + kind,
    endpoint = "/v1/" + type;
  const attributes = {
    fileName: local.name,
    fileSize: local.size,
    category: local.category,
    referenceName: local.name.replace(/\.[^.]+$/, ""),
  };
  const { data } = await request<Media>("POST", endpoint, {
    data: {
      type,
      attributes,
      relationships: { assetLibrary: { data: { type: library.type, id: library.id } } },
    },
  });
  if (!data || Array.isArray(data) || !data.attributes.uploadOperations?.length)
    throw new Error("Missing Apple upload operations for " + local.name);
  console.error("Reserved", local.name, data.id);
  let offset = 0;
  for (const op of [...data.attributes.uploadOperations].sort((a, b) => a.offset - b.offset)) {
    if (
      op.offset !== offset ||
      !Number.isSafeInteger(op.length) ||
      op.length <= 0 ||
      offset + op.length > bytes.length ||
      new URL(op.url).protocol !== "https:" ||
      op.method !== "PUT"
    )
      throw new Error("Unexpected upload operation for " + data.id);
    const headers = Object.fromEntries(op.requestHeaders.map((h) => [h.name, h.value]));
    let status: number;
    try {
      const result = await fetch(op.url, {
        method: op.method,
        headers,
        body: bytes.slice(offset, offset + op.length),
        redirect: "error",
        signal: AbortSignal.timeout(120000),
      });
      status = result.status;
      await result.arrayBuffer();
    } catch {
      throw new Error("Upload interrupted. Reconcile reservation " + data.id);
    }
    if (status < 200 || status >= 300) throw new Error("Upload returned " + status + " for " + data.id);
    offset += op.length;
  }
  if (offset !== bytes.length) throw new Error("Incomplete byte ranges for " + data.id);
  await request("PATCH", endpoint + "/" + data.id, {
    data: { type, id: data.id, attributes: { uploaded: true } },
  });
  return data.id;
}
