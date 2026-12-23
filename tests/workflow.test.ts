import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Plan } from "../scripts/assets.ts";

const dir = mkdtempSync(join(tmpdir(), "apple-page-test-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const file = join(dir, "plan.json"),
  receipt = join(dir, "run.snapshot.json");
const type = "APP_SCREENSHOT",
  group = "MAC_PROFILE",
  category = "APP_SCREENSHOTS_AND_PREVIEWS";
const files = ["red", "blue"].map((assetId) => {
  const path = assetId + ".png";
  const r = Bun.spawnSync([
    "ffmpeg",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=" + assetId + ":s=16x16",
    "-frames:v",
    "1",
    join(dir, path),
  ]);
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
  return { path, assetId, group, type };
});
const plan: Plan = {
  appId: "1234",
  bundleId: "com.example.Trails",
  platform: "MAC_OS",
  build: "42",
  version: "1.2.3",
  locale: "en-US",
  files,
  promotionalText: "promo.txt",
  removePlacementIds: ["old1", "old2"],
};
writeFileSync(join(dir, "promo.txt"), "Choose a trail.");
function writePlan(changes: Partial<Plan> = {}) {
  writeFileSync(file, JSON.stringify({ ...plan, ...changes }));
}
const rules = {
  features: [
    {
      featureId: "APP_STORE_VERSIONS",
      placementPolicies: [{ placementType: type, groupLimits: [{ groupIds: [group], maxCount: 3 }] }],
    },
  ],
  placementTypes: [
    {
      placementTypeId: type,
      acceptsAssetCategories: [category],
      specMappings: [{ placementGroupId: group, specs: ["test"] }],
    },
  ],
  imageSpecs: [
    {
      specId: "test",
      dimensions: { minWidth: 16, minHeight: 16, maxWidth: 16, maxHeight: 16 },
      fileExtensions: [".png"],
      maxFileSize: 999999,
    },
  ],
  videoSpecs: [],
};
function initialState() {
  return {
    rows: ["old1", "old2", "keep"],
    copy: "Old text",
    version: "WAITING_FOR_REVIEW",
    review: "original",
    state: "WAITING_FOR_REVIEW",
    linked: true,
    extraItem: false,
    buildId: "build",
    writes: [] as string[],
    failure: "",
    blocked: false,
  };
}
let state = initialState();
beforeEach(() => {
  state = initialState();
  rmSync(receipt, { force: true });
  writePlan();
});
const versionLink = { type: "appStoreVersions", id: "version" };
function version() {
  return {
    id: "version",
    attributes: {
      platform: plan.platform,
      versionString: plan.version,
      appVersionState: state.version,
      releaseType: "AFTER_APPROVAL",
    },
  };
}
const localization = () => ({
  id: "locale",
  attributes: { locale: plan.locale, promotionalText: state.copy },
});
function one(path: string) {
  switch (path) {
    case "/v1/apps/1234":
      return { attributes: { bundleId: plan.bundleId } };
    case "/v1/apps/1234/assetLibrary":
      return { id: "library", type: "appAssetLibraries" };
    case "/v1/appStoreVersions/version":
      return version();
    case "/v1/appStoreVersions/version/build":
      return { id: state.buildId, attributes: { version: plan.build, processingState: "VALID" } };
    case "/v1/appStoreVersionLocalizations/locale":
      return localization();
    default:
      throw new Error("Unexpected GET " + path);
  }
}
function list(path: string) {
  switch (path.split("?")[0]) {
    case "/v1/appAssetLibraryRefData":
      return [{ attributes: rules }];
    case "/v1/apps/1234/appStoreVersions":
      return [version()];
    case "/v1/appStoreVersions/version/appStoreVersionLocalizations":
      return [localization()];
    case "/v1/appAssetLibraries/library/videos":
      return [];
    case "/v1/appAssetLibraries/library/images":
      return files.map((f) => ({
        id: f.assetId,
        type: "appAssetLibraryImages",
        attributes: {
          fileName: f.path,
          fileSize: Bun.file(join(dir, f.path)).size,
          category,
          specId: "test",
          state: state.blocked && f.assetId === "blue" ? "FAILED" : "PREPARE_FOR_SUBMISSION",
        },
      }));
    case "/v1/appStoreVersionLocalizations/locale/placements":
      return state.rows.map((id) => ({
        id,
        attributes: { placementType: type, placementGroup: group, state: "ACTIVE" },
        relationships: {
          image: { data: { type: "appAssetLibraryImages", id: id.replace(/^added-/, "") } },
        },
      }));
    case "/v1/apps/1234/reviewSubmissions":
      return [
        { id: "peer", attributes: { platform: "IOS", state: "WAITING_FOR_REVIEW" } },
        {
          id: state.review,
          attributes: { platform: plan.platform, state: state.state },
          relationships: { appStoreVersionForReview: { data: state.linked ? versionLink : null } },
        },
      ];
    case "/v1/reviewSubmissions/" + state.review + "/items":
      return state.linked
        ? [
            { relationships: { appStoreVersion: { data: versionLink } } },
            ...(state.extraItem ? [{}] : []),
          ]
        : [];
    default:
      throw new Error("Unexpected list " + path);
  }
}
type Body = {
  data: {
    attributes: { canceled?: boolean; submitted?: boolean; promotionalText: string };
    relationships: {
      image: { data: { id: string } };
      orderedPlacements: { data: { id: string }[] };
      appStoreVersion: { data: typeof versionLink };
    };
  };
};
function request(method: string, path: string, body: Body) {
  const action = method + " " + path;
  state.writes.push(action);
  switch (action) {
    case "PATCH /v1/reviewSubmissions/original":
      expect(body.data.attributes.canceled).toBe(true);
      state.version = "DEVELOPER_REJECTED";
      state.state = "COMPLETE";
      break;
    case "DELETE /v1/appAssetLibraryPlacements/old1":
    case "DELETE /v1/appAssetLibraryPlacements/old2":
      if (state.failure === "before") throw new Error("Offline");
      state.rows = state.rows.filter((id) => id !== path.split("/").at(-1));
      if (state.failure === "after") throw new Error("Response lost");
      break;
    case "POST /v1/appAssetLibraryPlacements":
      expect(state.rows.length).toBeLessThan(3);
      state.rows.push("added-" + body.data.relationships.image.data.id);
      break;
    case "POST /v1/appAssetLibraryPlacementOrderingRequests":
      state.rows = body.data.relationships.orderedPlacements.data.map((p) => p.id);
      break;
    case "PATCH /v1/appStoreVersionLocalizations/locale":
      state.copy = body.data.attributes.promotionalText;
      break;
    case "POST /v1/reviewSubmissions":
      state.review = "draft";
      state.state = "READY_FOR_REVIEW";
      state.linked = false;
      return { data: { id: state.review } };
    case "POST /v1/reviewSubmissionItems":
      expect(body.data.relationships.appStoreVersion.data).toEqual(versionLink);
      state.linked = true;
      state.version = "READY_FOR_REVIEW";
      break;
    case "PATCH /v1/reviewSubmissions/draft":
      expect(body.data.attributes.submitted).toBe(true);
      state.version = state.state = "WAITING_FOR_REVIEW";
      break;
    default:
      throw new Error("Unexpected write " + action);
  }
  return { data: null };
}
mock.module("../scripts/asc.ts", () => ({
  one,
  list,
  request,
  digest: (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex"),
  transfer: () => {
    state.writes.push("transfer");
    throw new Error("Unexpected transfer");
  },
}));
const { run } = await import("../scripts/assets.ts");
const { execute } = await import("../scripts/publish.ts");
const publish = (command: string, ...args: string[]) => execute([command, file, receipt, ...args]);

test("rejects empty and malformed plans offline", async () => {
  writePlan({ files: [] });
  await expect(run(["check", file])).rejects.toThrow("at least one");
  writePlan({ files: [{ path: "", type, group }] });
  await expect(run(["check", file])).rejects.toThrow("path");
});
test("a missing or failed final pin blocks all transfers", async () => {
  for (const assetId of ["missing", "blue"]) {
    state.blocked = true;
    writePlan({
      files: [
        { path: "red.png", type, group },
        { path: "blue.png", assetId, type, group },
      ],
    });
    await expect(run(["upload", file, "1234"])).rejects.toThrow(
      assetId === "missing" ? "Pinned asset missing" : "FAILED",
    );
  }
  expect(state.writes).toEqual([]);
});
test("a shared submission, stale placement or excess retained media blocks the snapshot", async () => {
  state.extraItem = true;
  await expect(publish("snapshot")).rejects.toThrow("review items");
  state.extraItem = false;
  writePlan({ removePlacementIds: ["absent"] });
  await expect(publish("snapshot")).rejects.toThrow("Unknown");
  writePlan({ removePlacementIds: [] });
  await expect(publish("snapshot")).rejects.toThrow("Too many placements");
  expect(state.writes).toEqual([]);
});
test("checks confirmations, current review items and original build before cancellation", async () => {
  await publish("snapshot");
  await expect(publish("withdraw", "peer")).rejects.toThrow("Wrong explicit");
  state.extraItem = true;
  await expect(publish("withdraw", "original")).rejects.toThrow("review items");
  state.extraItem = false;
  state.buildId = "other";
  await expect(publish("withdraw", "original")).rejects.toThrow("changed");
  expect(state.writes).toEqual([]);
});
test("recovers a committed deletion, reorders a full group and resubmits the same build once", async () => {
  const snapshot = await publish("snapshot");
  expect(snapshot.desiredOrderMatches).toBe(false);
  await expect(publish("apply", "locale")).rejects.toThrow("still pending");
  await publish("withdraw", "original");
  await expect(publish("resubmit", "build")).rejects.toThrow("Apply");
  state.failure = "after";
  await expect(publish("apply", "locale")).rejects.toThrow("Response lost");
  expect((await publish("status")).pending?.step.kind).toBe("remove");
  state.failure = "";
  const applied = await publish("apply", "locale");
  expect(applied.desiredOrderMatches && applied.copyMatches).toBe(true);
  expect(state.rows).toEqual(["added-red", "added-blue", "keep"]);
  expect(state.copy).toBe("Choose a trail.");
  const count = state.writes.length;
  await publish("apply", "locale");
  expect(state.writes.length).toBe(count);
  expect(state.writes.filter((w) => w.endsWith("/old1"))).toHaveLength(1);
  await expect(publish("resubmit", "42")).rejects.toThrow("Wrong explicit");
  const submitted = await publish("resubmit", "build");
  expect(submitted.submitted && submitted.otherSubmissionIdsUnchanged).toBe(true);
  expect(submitted.submission?.state).toBe("WAITING_FOR_REVIEW");
  await publish("resubmit", "build");
  expect(state.writes.length).toBe(count + 3);
});
test("requires an explicit retry when a write has no visible effect", async () => {
  state.state = "COMPLETE";
  state.version = "PREPARE_FOR_SUBMISSION";
  await publish("snapshot");
  state.failure = "before";
  await expect(publish("apply", "locale")).rejects.toThrow("Offline");
  state.failure = "";
  await expect(publish("apply", "locale")).rejects.toThrow("Unconfirmed");
  const token = (await publish("status")).pending?.token;
  if (!token) throw new Error("Missing recovery token");
  expect(state.writes.length).toBe(1);
  expect((await publish("apply", "locale", token)).desiredOrderMatches).toBe(true);
  await expect(publish("resubmit", "build")).rejects.toThrow("same-build");
});
test("leaves a concurrent edit alone", async () => {
  await publish("snapshot");
  state.copy = "Another edit";
  await expect(publish("withdraw", "original")).rejects.toThrow("Unexpected remote");
  expect(state.writes).toEqual([]);
});
