// @file: placements.ts
// @desc: plan scoped product page placement edits
import { list, type Link } from "./asc.ts";
import type { inspect } from "./assets.ts";

export type Inspection = Awaited<ReturnType<typeof inspect>>;
export type Slot = { group: string; type: string; asset: Link };
export type Placement = Slot & { id: string };
export type ChangeSet = { initial: Placement[]; desired: Slot[]; limits: Record<string, number> };
export const bucket = (p: Slot) => p.group + "/" + p.type;
export const key = (p: Slot) => bucket(p) + "/" + p.asset.type + "/" + p.asset.id;
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function ensure(ok: unknown, reason: string): asserts ok {
  if (!ok) throw new Error(reason);
}
const active = [
  "ACTIVE",
  "PARENT_PREPARE_FOR_SUBMISSION",
  "PARENT_READY_FOR_REVIEW",
  "PARENT_WAITING_FOR_REVIEW",
  "PARENT_IN_REVIEW",
  "PARENT_APPROVED",
];

export function parseInventory(inventory: Inspection["inventory"]): Placement[] {
  const result = inventory.map((p) => {
    const { asset, id, group, type, state } = p;
    ensure(
      asset &&
        !Array.isArray(asset) &&
        asset.id &&
        ["appAssetLibraryImages", "appAssetLibraryVideos"].includes(asset.type) &&
        typeof group === "string" &&
        typeof type === "string" &&
        active.includes(String(state)),
      "Check inactive or unknown placement " + id,
    );
    return { id, group, type, asset: { type: asset.type, id: asset.id } };
  });
  ensure(new Set(result.map(key)).size === result.length, "Duplicate placement in live inventory");
  return result;
}

export async function readPlacements(localeId: string) {
  const live = await list(
    "/v1/appStoreVersionLocalizations/" +
      localeId +
      "/placements?include=image,video&sort=placementGroupPosition&limit=200",
  );
  return parseInventory(
    live.map((p) => ({
      id: p.id,
      group: p.attributes.placementGroup,
      type: p.attributes.placementType,
      state: p.attributes.state,
      asset: p.relationships?.image?.data ?? p.relationships?.video?.data,
    })),
  );
}

export function planChanges(view: Inspection): ChangeSet {
  const initial = parseInventory(view.inventory);
  const limits: Record<string, number> = {};
  const requested = view.staged.map((a) => {
    ensure(a.id && a.ready && a.resource && a.limit, "Wait for a compatible processed asset: " + a.name);
    const slot = { group: a.group, type: a.placementType, asset: { type: a.resource, id: a.id } };
    limits[bucket(slot)] = a.limit;
    return slot;
  });
  ensure(
    new Set(requested.map(key)).size === requested.length,
    "Two entries resolve to the same library asset",
  );
  const removing = new Set(view.removePlacementIds);
  for (const id of removing) {
    const old = initial.find((p) => p.id === id);
    ensure(
      old && !requested.some((p) => key(p) === key(old)),
      "Unknown or still required placement " + id,
    );
    ensure(
      requested.some((p) => p.type === old.type),
      "Removal needs replacement media of the same type",
    );
  }
  const keep = initial.filter((p) => !removing.has(p.id) && !requested.some((a) => key(a) === key(p)));
  const desired: Slot[] = [
    ...requested,
    ...keep.map(({ type, group, asset }) => ({ type, group, asset })),
  ];
  for (const [name, limit] of Object.entries(limits)) {
    ensure(
      desired.filter((p) => bucket(p) === name).length <= limit,
      "Too many placements in " + name + ". Check removePlacementIds.",
    );
  }
  return { initial, desired, limits };
}

// Compare order within each media type. The API can interleave different groups.
export function sequence(slots: Slot[]) {
  return [...new Set(slots.map(bucket))]
    .sort()
    .map((name) => slots.filter((p) => bucket(p) === name).map(key));
}
export function fingerprint(slots: Placement[]) {
  const ids = new Map(slots.map((p) => [key(p), p.id]));
  return sequence(slots).map((group) => group.map((k) => [k, ids.get(k)]));
}
export type Edit =
  | { kind: "add"; slot: Slot }
  | { kind: "remove"; placement: Placement }
  | { kind: "order"; group: string; ordered: Placement[] };
export function nextEdit(plan: ChangeSet, current: Placement[]): Edit | undefined {
  const { initial, desired, limits } = plan;
  const obsolete = current.filter((p) => !desired.some((d) => key(d) === key(p)));
  for (const old of obsolete)
    ensure(
      initial.some((p) => p.id === old.id && key(p) === key(old)),
      "Refusing to remove a placement outside the snapshot",
    );
  const missing = desired.filter((p) => !current.some((c) => key(c) === key(p)));
  // Fill available capacity before detaching a previous placement.
  for (const slot of missing) {
    const limit = limits[bucket(slot)];
    ensure(limit, "No verified capacity for " + bucket(slot));
    if (current.filter((p) => bucket(p) === bucket(slot)).length < limit) return { kind: "add", slot };
  }
  const full = missing[0];
  const drop = full ? obsolete.find((p) => bucket(p) === bucket(full)) : obsolete[0];
  if (drop) return { kind: "remove", placement: drop };
  ensure(!full, "No authorized placement can be removed to free capacity");
  const sortTypes = ["APP_PREVIEW", "APP_SCREENSHOT"];
  for (const group of new Set(desired.map((p) => p.group))) {
    const now = current.filter((c) => c.group === group);
    const wanted = desired.filter((c) => c.group === group);
    if (same(sequence(now), sequence(wanted))) continue;
    ensure(
      now.every((p) => sortTypes.includes(p.type)),
      "Unexpected non-orderable group " + group,
    );
    const ordered = sortTypes.flatMap((type) =>
      wanted
        .filter((w) => w.type === type)
        .map((w) => {
          const live = now.find((c) => key(c) === key(w));
          ensure(live, "Cannot order an absent placement");
          return live;
        }),
    );
    return { kind: "order", group, ordered };
  }
  return undefined;
}

export function editRequest(edit: Edit, localeId: string) {
  const localization = { data: { type: "appStoreVersionLocalizations", id: localeId } };
  if (edit.kind === "remove")
    return {
      method: "DELETE" as const,
      path: "/v1/appAssetLibraryPlacements/" + edit.placement.id,
      body: undefined,
    };
  if (edit.kind === "add") {
    const { asset, group, type } = edit.slot;
    const field = asset.type === "appAssetLibraryImages" ? "image" : "video";
    return {
      method: "POST" as const,
      path: "/v1/appAssetLibraryPlacements",
      body: {
        data: {
          type: "appAssetLibraryPlacements",
          attributes: { placementType: type, placementGroup: group },
          relationships: { [field]: { data: asset }, appStoreVersionLocalization: localization },
        },
      },
    };
  }
  return {
    method: "POST" as const,
    path: "/v1/appAssetLibraryPlacementOrderingRequests",
    body: {
      data: {
        type: "appAssetLibraryPlacementOrderingRequests",
        attributes: { placementGroup: edit.group },
        relationships: {
          appStoreVersionLocalization: localization,
          orderedPlacements: {
            data: edit.ordered.map((p) => ({ type: "appAssetLibraryPlacements", id: p.id })),
          },
        },
      },
    },
  };
}

// Accept only the expected one-step change, including after a lost response.
export function observed(before: Placement[], after: Placement[], edit: Edit) {
  if (edit.kind === "add") {
    const added = after.find((p) => key(p) === key(edit.slot));
    return !!added && same(fingerprint(before), fingerprint(after.filter((p) => p.id !== added.id)));
  }
  if (edit.kind === "remove")
    return same(fingerprint(before.filter((p) => p.id !== edit.placement.id)), fingerprint(after));
  return same(
    fingerprint([...before.filter((p) => p.group !== edit.group), ...edit.ordered]),
    fingerprint(after),
  );
}
