// @file: assets.ts
// @desc: check and stage product page media
import { basename, dirname, extname, resolve } from "node:path";
import { digest, list, one, transfer, type Media, type Resource } from "./asc.ts";

type FileEntry = { assetId?: string; path: string; type: string; group: string };
export type Plan = {
  appId: string;
  bundleId: string;
  platform: "IOS" | "MAC_OS";
  version: string;
  build: string;
  locale: string;
  files: FileEntry[];
  promotionalText?: string;
  removePlacementIds?: string[];
};
type Spec = {
  specId: string;
  dimensions: { minWidth: number; maxWidth: number; minHeight: number; maxHeight: number };
  fileExtensions: string[];
  maxFileSize: number;
  aspectRatio?: string;
  frameRates?: { minFps: number; maxFps: number }[];
};
type Rules = {
  features: {
    featureId: string;
    placementPolicies: {
      placementType: string;
      groupLimits: { groupIds: string[]; maxCount: number }[];
    }[];
  }[];
  placementTypes: {
    placementTypeId: string;
    acceptsAssetCategories: string[];
    specMappings: { placementGroupId: string; specs: string[] }[];
  }[];
  imageSpecs: Spec[];
  videoSpecs: Spec[];
};
type Stream = {
  codec_type: string;
  codec_name: string;
  width: number;
  height: number;
  duration: string;
  avg_frame_rate: string;
  pix_fmt: string;
};
const types = [
  "APP_SCREENSHOT",
  "APP_PREVIEW",
  "PRODUCT_PAGE_HEADER_ASSET",
  "APP_STORE_SEARCH_RESULTS_ASSET",
];
function probe(path: string) {
  const r = Bun.spawnSync(
    ["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-show_streams", "-of", "json", path],
    {
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  if (r.exitCode !== 0) throw new Error("Cannot probe " + path);
  const data = JSON.parse(r.stdout.toString()) as { streams: Stream[] };
  const streams = data.streams.filter((s) => s.codec_type === "video"),
    video = streams[0];
  if (streams.length !== 1 || !video?.width || !video.height)
    throw new Error("Expected one image or video stream: " + path);
  const [n, d] = video.avg_frame_rate.split("/").map(Number);
  return {
    width: video.width,
    height: video.height,
    codec: video.codec_name,
    pixels: video.pix_fmt,
    fps: Number(n) / Number(d),
    seconds: Number(video.duration),
    audio: data.streams.some((s) => s.codec_type === "audio"),
  };
}
async function inspectFile(file: FileEntry, dir: string, plan: Plan, rules?: Rules) {
  const { group, type } = file;
  const path = resolve(dir, file.path);
  const ext = extname(path).toLowerCase();
  const movie = type === "APP_PREVIEW",
    creative = types.slice(2).includes(type);
  const category = creative ? "CREATIVE_ASSETS" : "APP_SCREENSHOTS_AND_PREVIEWS";
  if (
    !types.includes(type) ||
    !group ||
    !(movie ? [".mp4", ".mov", ".m4v"] : [".png", ".jpg", ".jpeg"]).includes(ext)
  )
    throw new Error("Unsupported placement or extension: " + file.path);
  if (
    plan.platform === "MAC_OS"
      ? group !== "MAC_PROFILE" || creative
      : creative
        ? group !== "DEFAULT_PROFILE"
        : !/^IP(HONE|AD)_/.test(group)
  )
    throw new Error("Placement group does not match platform: " + group);
  if (file.assetId !== undefined && (typeof file.assetId !== "string" || !file.assetId.trim()))
    throw new Error("Invalid asset ID for " + file.path);
  const info = probe(path);
  if (
    movie &&
    !(
      info.seconds >= 15 &&
      info.seconds <= 30 &&
      info.fps > 0 &&
      info.fps <= 30.01 &&
      info.audio &&
      info.codec === "h264"
    )
  )
    throw new Error("Expected a 15–30s H.264 preview at up to 30 fps with an audio track: " + path);
  if (
    !movie &&
    (!["png", "mjpeg"].includes(info.codec) || /^(rgba|argb|bgra|abgr|yuva|ya|pal8)/.test(info.pixels))
  )
    throw new Error("Use an opaque RGB PNG or JPEG: " + path);
  const size = Bun.file(path).size;
  const placement = rules?.placementTypes.find((t) => t.placementTypeId === type);
  const allowed = placement?.specMappings.find((m) => m.placementGroupId === group)?.specs;
  const matches = (movie ? rules?.videoSpecs : rules?.imageSpecs)
    ?.filter((s) => {
      const d = s.dimensions;
      if (s.aspectRatio && (d.minWidth !== d.maxWidth || d.minHeight !== d.maxHeight)) {
        const [across, down] = s.aspectRatio.split(":").map(Number);
        if (!across || !down || Math.abs((info.width * down) / across - info.height) > 1) return false;
      }
      return (
        allowed?.includes(s.specId) &&
        s.fileExtensions.includes(ext) &&
        size <= s.maxFileSize &&
        info.width >= d.minWidth &&
        info.width <= d.maxWidth &&
        info.height >= d.minHeight &&
        info.height <= d.maxHeight &&
        (!movie ||
          !s.frameRates ||
          s.frameRates.some((rate) => info.fps >= rate.minFps - 0.01 && info.fps <= rate.maxFps + 0.01))
      );
    })
    .map((s) => s.specId);
  if (rules && (!matches?.length || !placement?.acceptsAssetCategories.includes(category)))
    throw new Error("Placement specifications do not match " + file.path + " for " + group);
  const hash = digest(await Bun.file(path).bytes());
  const stem = basename(path, extname(path))
    .replace(/[^A-Za-z0-9_-]/g, "-")
    .slice(0, 45);
  return {
    path,
    assetId: file.assetId,
    hash,
    size,
    category,
    name: stem + "-" + hash.slice(0, 16) + ext,
    group,
    type,
    matches,
    movie,
    width: info.width,
    height: info.height,
    seconds: movie ? info.seconds : undefined,
  };
}

export async function run(args: string[]) {
  const [mode, input, extra, ...rest] = args;
  if (
    !mode ||
    !input ||
    !["check", "inspect", "upload"].includes(mode) ||
    rest.length ||
    (mode === "inspect" && extra)
  )
    throw new Error("Usage: assets.ts check PLAN [REF.json] | inspect PLAN | upload PLAN APP_ID");
  const dir = dirname(resolve(input));
  const plan = (await Bun.file(input).json()) as Plan;
  if (
    !plan ||
    !["IOS", "MAC_OS"].includes(plan.platform) ||
    !Array.isArray(plan.files) ||
    !plan.files.length
  )
    throw new Error("Expected platform IOS or MAC_OS and at least one media file");
  if (
    plan.files.some(
      (f) => !f || ![f.path, f.type, f.group].every((v) => typeof v === "string" && v.trim().length > 0),
    )
  )
    throw new Error("Every media file needs a path, type and group");
  if (
    plan.removePlacementIds !== undefined &&
    (!Array.isArray(plan.removePlacementIds) ||
      plan.removePlacementIds.some((v) => typeof v !== "string" || !v.trim()) ||
      new Set(plan.removePlacementIds).size !== plan.removePlacementIds.length)
  )
    throw new Error("Specify unique placement IDs to remove");
  const { platform, appId, bundleId, version, build, locale } = plan;
  if (
    mode !== "check" &&
    (![appId, bundleId, version, build, locale].every((v) => typeof v === "string" && v.trim().length) ||
      !/^\d+$/.test(appId))
  )
    throw new Error("Provide exact string target values");
  if (mode === "upload" && extra !== appId)
    throw new Error("Supply the intended app ID as the last argument");
  let promo: string | undefined;
  if (plan.promotionalText) {
    promo = (await Bun.file(resolve(dir, plan.promotionalText)).text()).trim();
    if (!promo || Array.from(promo).length > 170)
      throw new Error("Promotional text must contain 1–170 characters");
  }
  const ref =
    mode === "check"
      ? extra
        ? await Bun.file(extra).json()
        : undefined
      : await list<Rules>("/v1/appAssetLibraryRefData");
  const rules: Rules | undefined = (Array.isArray(ref) ? ref[0] : ref?.data?.[0])?.attributes;
  if ((extra || mode !== "check") && !rules) throw new Error("Missing Apple reference data");
  const files: Awaited<ReturnType<typeof inspectFile>>[] = [];
  const policies = rules?.features.find((f) => f.featureId === "APP_STORE_VERSIONS")?.placementPolicies;
  for (const file of plan.files) {
    const local = await inspectFile(file, dir, plan, rules);
    const group = files.filter((a) => a.type === file.type && a.group === file.group);
    const limit = policies
      ?.find((p) => p.placementType === file.type)
      ?.groupLimits.find((g) => g.groupIds.includes(file.group))?.maxCount;
    if (rules && limit === undefined) throw new Error("No placement policy for " + file.group);
    if (group.length >= (limit ?? (local.movie ? 3 : local.type === "APP_SCREENSHOT" ? 10 : 1)))
      throw new Error("Too many assets in " + file.group);
    if (group.some((a) => a.hash === local.hash))
      throw new Error("Duplicate in " + file.group + ": " + file.path);
    files.push(local);
  }
  const target = { appId, bundleId, platform, version, build, locale };
  const localReport = {
    target,
    checkedAgainstReference: Boolean(rules),
    promotionalCharacters: promo === undefined ? undefined : Array.from(promo).length,
    files,
  };
  if (mode === "check") return localReport;
  const app = await one("/v1/apps/" + appId);
  if (app.attributes.bundleId !== bundleId) throw new Error("Bundle ID does not match app ID");
  const versions = (
    await list("/v1/apps/" + appId + "/appStoreVersions?filter[platform]=" + platform + "&limit=200")
  ).filter((v) => v.attributes.versionString === version && v.attributes.platform === platform);
  const v = versions[0];
  if (versions.length !== 1 || !v) throw new Error("Expected exactly one matching app version");
  const base = "/v1/appStoreVersions/" + v.id;
  const binary = await one(base + "/build");
  if (binary.attributes.version !== build || binary.attributes.processingState !== "VALID")
    throw new Error("Unexpected attached build or processing state");
  const locales = (await list(base + "/appStoreVersionLocalizations")).filter(
    (l) => l.attributes.locale === locale,
  );
  const l = locales[0];
  if (!l || locales.length !== 1) throw new Error("Expected one existing version localization");
  const library = await one("/v1/apps/" + appId + "/assetLibrary");
  const placements = await list(
    "/v1/appStoreVersionLocalizations/" +
      l.id +
      "/placements?include=image,video&sort=placementGroupPosition&limit=200",
  );
  const known = (
    await Promise.all(
      ["images", "videos"].map((k) =>
        list<Media>("/v1/appAssetLibraries/" + library.id + "/" + k + "?limit=200"),
      ),
    )
  ).flat();
  const inventory = placements.map((p) => ({
    id: p.id,
    group: p.attributes.placementGroup,
    type: p.attributes.placementType,
    state: p.attributes.state,
    asset: p.relationships?.image?.data ?? p.relationships?.video?.data,
  }));
  // Resolve every pin, mismatch and blocked reservation before the first POST.
  const resolveAsset = (file: (typeof files)[number]): Resource<Media> | undefined => {
    const kind = file.movie ? "Videos" : "Images";
    const found = known.filter(
      (a) =>
        (file.assetId ? a.id === file.assetId : a.attributes.fileName === file.name) &&
        a.attributes.state !== "ARCHIVED",
    );
    const asset = found[0];
    if (file.assetId && !asset)
      throw new Error("Pinned asset missing from this library: " + file.assetId);
    if (
      found.length > 1 ||
      (asset &&
        (asset.type !== "appAssetLibrary" + kind ||
          asset.attributes.fileSize !== file.size ||
          (asset.attributes.specId && !file.matches?.includes(asset.attributes.specId)) ||
          asset.attributes.category !== file.category))
    )
      throw new Error("Ambiguous library match for " + file.name);
    if (
      mode === "upload" &&
      asset &&
      ["FAILED", "REJECTED", "AWAITING_UPLOAD"].includes(asset.attributes.state)
    )
      throw new Error(
        "Inspect " + file.name + " in state " + asset.attributes.state + " before retrying",
      );
    return asset;
  };
  const preflight = files.map(resolveAsset);
  const staged = [];
  for (const [index, file] of files.entries()) {
    const kind = file.movie ? "Videos" : "Images";
    let asset = preflight[index] ?? resolveAsset(file);
    if (!asset && mode === "upload") {
      const id = await transfer(library, kind, file);
      asset = await one<Media>("/v1/appAssetLibrary" + kind + "/" + id);
      known.push(asset);
    }
    const state = asset?.attributes.state ?? "MISSING";
    const compatible = !!asset?.attributes.specId && file.matches?.includes(asset.attributes.specId);
    const ready =
      !!compatible &&
      [
        "PREPARE_FOR_SUBMISSION",
        "APPROVED",
        "READY_FOR_REVIEW",
        "WAITING_FOR_REVIEW",
        "IN_REVIEW",
        "ACCEPTED",
      ].includes(state);
    const position = inventory
      .filter((p) => p.group === file.group && p.type === file.type)
      .findIndex((p) => asset && p.asset && !Array.isArray(p.asset) && p.asset.id === asset.id);
    staged.push({
      hash: file.hash,
      limit: policies
        ?.find((p) => p.placementType === file.type)
        ?.groupLimits.find((g) => g.groupIds.includes(file.group))?.maxCount,
      name: asset?.attributes.fileName ?? file.name,
      group: file.group,
      placementType: file.type,
      id: asset?.id,
      resource: asset?.type,
      state,
      compatible,
      ready,
      position: position < 0 ? null : position + 1,
    });
    if (mode === "upload" && ["FAILED", "REJECTED", "AWAITING_UPLOAD"].includes(state))
      throw new Error("Inspect " + file.name + " in state " + state + " before retrying");
  }
  return {
    target,
    removePlacementIds: plan.removePlacementIds ?? [],
    promotionalText: promo,
    versionId: v.id,
    versionState: v.attributes.appVersionState,
    releaseType: v.attributes.releaseType,
    buildId: binary.id,
    localizationId: l.id,
    promotionalTextMatches: promo === undefined ? undefined : l.attributes.promotionalText === promo,
    inventory,
    staged,
  };
}

export async function inspect(input: string) {
  const result = await run(["inspect", input]);
  if (!("staged" in result)) throw new Error("Missing inspection data");
  return result;
}

if (import.meta.main) {
  try {
    console.log(JSON.stringify(await run(Bun.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Media operation failed");
    process.exitCode = 1;
  }
}
