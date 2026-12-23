// @file: publish.ts
// @desc: apply and resume scoped listing changes
import { writeFileSync, readFileSync, renameSync, unlinkSync, openSync, closeSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { digest, list, one, request, type Resource } from "./asc.ts";
import { inspect } from "./assets.ts";
import {
  ensure,
  same,
  key,
  planChanges,
  parseInventory,
  fingerprint,
  sequence,
  nextEdit,
  observed,
  readPlacements,
  editRequest,
  type Edit,
  type Inspection,
  type ChangeSet,
  type Placement,
} from "./placements.ts";

type Review = { id: string; platform: string; state: string; versionId?: string };
type Action = "withdraw" | "apply" | "resubmit";
type Step = Edit | { kind: "cancel" | "copy" | "draft" | "item" | "submit" };
type Snapshot = {
  schema: 1;
  signature: string;
  target: Inspection["target"];
  version: string;
  build: string;
  locale: string;
  release: string;
  originalReview?: string;
  peers: Review[];
  changes: ChangeSet;
  previousCopy: string | null;
  desiredCopy: string | null;
  current: Placement[];
  copy: string | null;
  withdrawn: boolean;
  draft?: string;
  linked?: boolean;
  submitted?: boolean;
  pending?: { token: string; action: Action; step: Step };
};
const editable = ["DEVELOPER_REJECTED", "PREPARE_FOR_SUBMISSION", "METADATA_REJECTED", "REJECTED"];
const locked = ["WAITING_FOR_REVIEW", "IN_REVIEW"];
const reviewPath = "/v1/reviewSubmissions";
function signature(v: Inspection) {
  return digest(
    Buffer.from(
      JSON.stringify([
        v.target,
        v.versionId,
        v.buildId,
        v.localizationId,
        v.releaseType,
        v.promotionalText,
        v.removePlacementIds,
        v.staged.map((a) => [a.id, a.resource, a.hash, a.group, a.placementType, a.limit]),
      ]),
    ),
  );
}
function reviewInfo(s: Resource): Review {
  const link = s.relationships?.appStoreVersionForReview?.data;
  return {
    id: s.id,
    platform: String(s.attributes.platform),
    state: String(s.attributes.state),
    versionId: !Array.isArray(link) ? link?.id : undefined,
  };
}
async function submissions(view: Inspection) {
  const rows = await list(
    "/v1/apps/" + view.target.appId + "/reviewSubmissions?include=appStoreVersionForReview&limit=200",
  );
  const open = rows.map(reviewInfo).filter((r) => r.state !== "COMPLETE");
  const ours = open.filter((r) => r.platform === view.target.platform);
  ensure(ours.length <= 1, "Multiple open submissions on this platform. Resolve the scope manually.");
  return { ours: ours[0], peers: open.filter((r) => r.platform !== view.target.platform) };
}
async function items(review: string, version: string) {
  const rows = await list(reviewPath + "/" + review + "/items?include=appStoreVersion&limit=200");
  if (rows.length === 0) return 0;
  const link = rows[0]?.relationships?.appStoreVersion?.data;
  ensure(
    rows.length === 1 &&
      !Array.isArray(link) &&
      link?.id === version &&
      link.type === "appStoreVersions",
    "Submission includes other or unexpected review items",
  );
  return 1;
}
async function getCopy(id: string) {
  const s = (await one("/v1/appStoreVersionLocalizations/" + id)).attributes.promotionalText;
  ensure(s === null || typeof s === "string", "Cannot read original promotional text");
  return s;
}
async function targetState(s: Snapshot) {
  const base = "/v1/appStoreVersions/" + s.version;
  const [v, b] = await Promise.all([one(base), one(base + "/build")]);
  ensure(
    v.attributes.platform === s.target.platform &&
      v.attributes.versionString === s.target.version &&
      v.attributes.releaseType === s.release &&
      b.id === s.build &&
      b.attributes.version === s.target.build &&
      b.attributes.processingState === "VALID",
    "Version, release mode or build changed",
  );
  return String(v.attributes.appVersionState);
}
function checkReady(v: Inspection) {
  ensure(
    v.staged.length > 0 && v.staged.every((a) => a.ready),
    "Check processing state and compatibility for all assets",
  );
  ensure(
    v.buildId && v.localizationId && v.versionId && typeof v.releaseType === "string",
    "Incomplete target identity",
  );
}
function snapshot(
  view: Inspection,
  review: Review | undefined,
  peers: Review[],
  copy: string | null,
): Snapshot {
  checkReady(view);
  if (review)
    ensure(
      review.state === "WAITING_FOR_REVIEW" &&
        review.versionId === view.versionId &&
        view.versionState === review.state,
      "Only a matching waiting submission can be withdrawn",
    );
  else ensure(editable.includes(String(view.versionState)), "Version is not editable");
  const changes = planChanges(view);
  return {
    schema: 1,
    signature: signature(view),
    target: view.target,
    version: view.versionId,
    build: view.buildId,
    locale: view.localizationId,
    release: String(view.releaseType),
    originalReview: review?.id,
    peers,
    changes,
    previousCopy: copy,
    desiredCopy: view.promotionalText ?? copy,
    current: changes.initial,
    copy,
    withdrawn: false,
  };
}
function summary(
  s: Snapshot,
  review: Review | undefined,
  peers: Review[],
  view: Inspection,
  copy: string | null,
) {
  const original = s.changes.initial;
  const desired = s.changes.desired;
  const current = parseInventory(view.inventory);
  return {
    target: s.target,
    versionId: s.version,
    buildId: s.build,
    localeId: s.locale,
    releaseType: s.release,
    versionState: view.versionState,
    originalSubmission: s.originalReview,
    submission: review ?? null,
    otherPlatforms: peers,
    otherSubmissionIdsUnchanged: same(s.peers.map((p) => p.id).sort(), peers.map((p) => p.id).sort()),
    additions: desired.filter((d) => !original.some((o) => key(o) === key(d))).map(key),
    removals: original.filter((o) => !desired.some((d) => key(o) === key(d))).map((o) => o.id),
    desiredOrder: sequence(desired),
    desiredOrderMatches: same(sequence(desired), sequence(current)),
    copyChanged: s.previousCopy !== s.desiredCopy,
    copyMatches: s.desiredCopy === copy,
    inventoryMatchesReceipt: same(fingerprint(s.current), fingerprint(current)),
    pending: s.pending ?? null,
    withdrawn: s.withdrawn,
    submitted: s.submitted ?? false,
    allAssetsReady: view.staged.every((a) => a.ready),
    placements: current.map((p) => ({ id: p.id, media: key(p) })),
  };
}

async function execute(args: string[]) {
  const [command, input, filename, confirmation, retry, ...extra] = args;
  ensure(
    command &&
      input &&
      filename &&
      ["snapshot", "status", "withdraw", "apply", "resubmit"].includes(command) &&
      filename.endsWith(".snapshot.json") &&
      !extra.length,
    "Usage: publish.ts snapshot|status|withdraw|apply|resubmit PLAN FILE.snapshot.json [CONFIRM_ID] [RETRY_TOKEN]",
  );
  const file = resolve(filename);
  const readOnly = command === "snapshot" || command === "status";
  ensure(
    readOnly ? !confirmation : !!confirmation,
    "Use a confirmation ID only for a requested mutation",
  );
  const tmp = file + "." + randomUUID();
  const lock = file + ".lock";
  const handle = readOnly ? undefined : openSync(lock, "wx", 0o600);
  try {
    let view = await inspect(input);
    let { ours, peers } = await submissions(view);
    let copy = await getCopy(view.localizationId);
    if (command === "snapshot") {
      if (ours) ensure((await items(ours.id, view.versionId)) === 1, "Cannot snapshot an empty review");
      const s = snapshot(view, ours, peers, copy);
      writeFileSync(file, JSON.stringify(s, null, 2), { mode: 0o600, flag: "wx" });
      return summary(s, ours, peers, view, copy);
    }
    const s = JSON.parse(readFileSync(file, "utf8")) as Snapshot;
    ensure(
      s.schema === 1 &&
        s.signature === signature(view) &&
        same(s.target, view.target) &&
        s.version === view.versionId &&
        s.build === view.buildId &&
        s.locale === view.localizationId &&
        s.release === view.releaseType,
      "Plan, files, target, library IDs or release setting changed. Reconcile before continuing.",
    );
    if (command === "status") return summary(s, ours, peers, view, copy);
    const action = command as Action;
    const expected = action === "withdraw" ? s.originalReview : action === "apply" ? s.locale : s.build;
    ensure(expected && confirmation === expected, "Wrong explicit confirmation ID for " + action);
    ensure(
      !s.pending || s.pending.action === action,
      "Reconcile the unfinished " + s.pending?.action + " command first",
    );
    ensure(!retry || s.pending?.token === retry, "Wrong recovery token");
    checkReady(view);
    const planned = planChanges({
      ...view,
      inventory: s.changes.initial.map((p) => ({ ...p, state: "ACTIVE" })),
    });
    ensure(
      same(planned, s.changes) && (view.promotionalText ?? s.previousCopy) === s.desiredCopy,
      "Snapshot does not match the planned edits",
    );
    const save = () => {
      writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600, flag: "wx" });
      renameSync(tmp, file);
    };
    const finish = () => {
      delete s.pending;
      save();
    };
    const begin = (step: Step) => {
      if (s.pending)
        ensure(
          same(s.pending.step, step) && retry === s.pending.token,
          "Unconfirmed operation. Read status and reconcile before explicitly retrying.",
        );
      s.pending = { token: randomUUID(), action, step };
      save();
    };
    const refresh = async () => {
      view = await inspect(input);
      ensure(s.signature === signature(view), "Target or media changed during operation");
      ({ ours, peers } = await submissions(view));
      copy = await getCopy(s.locale);
      return summary(s, ours, peers, view, copy);
    };
    const live = parseInventory(view.inventory);
    const pending = s.pending?.step;
    if (
      pending &&
      "kind" in pending &&
      ["add", "remove", "order"].includes(pending.kind) &&
      observed(s.current, live, pending as Edit)
    ) {
      s.current = live;
      finish();
    }
    if (s.pending?.step.kind === "copy" && copy === s.desiredCopy) {
      s.copy = copy;
      finish();
    }
    ensure(
      same(fingerprint(live), fingerprint(s.current)) && copy === s.copy,
      "Unexpected remote changes. Inspect the snapshot and live inventory.",
    );
    if (action === "withdraw") {
      const id = s.originalReview;
      ensure(id, "Missing original submission");
      if (s.withdrawn) return summary(s, ours, peers, view, copy);
      ensure(!s.draft && !s.submitted, "Refusing to cancel a replacement submission");
      if (ours?.state === "WAITING_FOR_REVIEW") {
        ensure(
          ours.id === id &&
            ours.versionId === s.version &&
            (await items(id, s.version)) === 1 &&
            (await targetState(s)) === "WAITING_FOR_REVIEW",
          "Original review no longer matches",
        );
        ensure(nextEdit(s.changes, live) || copy !== s.desiredCopy, "No changes require withdrawal");
        begin({ kind: "cancel" });
        await request("PATCH", reviewPath + "/" + id, {
          data: { type: "reviewSubmissions", id, attributes: { canceled: true } },
        });
      } else
        ensure(s.pending?.step.kind === "cancel", "Original submission changed outside this workflow");
      for (let attempt = 0; attempt < 20; attempt++) {
        const { ours: active } = await submissions(view);
        ensure(!active || active.id === id, "Unexpected new review");
        if (!active && editable.includes(await targetState(s))) {
          s.withdrawn = true;
          finish();
          return refresh();
        }
        await Bun.sleep(3000);
      }
      throw new Error("Cancellation still pending. Inspect status before resuming withdrawal.");
    }
    ensure(!s.originalReview || s.withdrawn, "The original review is still pending");
    if (action === "apply") {
      ensure(
        !ours && !s.draft && !s.submitted,
        "Applying media requires an editable version without a review draft",
      );
      const maxSteps = s.changes.initial.length + s.changes.desired.length * 2 + 2;
      for (let i = 0; i < maxSteps; i++) {
        ensure(editable.includes(await targetState(s)), "Version locked during placement changes");
        const before = await readPlacements(s.locale);
        ensure(
          same(fingerprint(before), fingerprint(s.current)),
          "Placement changed outside this operation",
        );
        const edit = nextEdit(s.changes, before);
        if (!edit) break;
        const operation = editRequest(edit, s.locale);
        begin(edit);
        await request(operation.method, operation.path, operation.body);
        const after = await readPlacements(s.locale);
        ensure(
          observed(before, after, edit),
          "Placement change is not confirmed. Inspect status and reconcile.",
        );
        s.current = after;
        finish();
      }
      ensure(!nextEdit(s.changes, s.current), "Placement operation limit reached");
      if (s.copy !== s.desiredCopy) {
        ensure((await getCopy(s.locale)) === s.copy, "Promotional text changed during placement edits");
        begin({ kind: "copy" });
        await request("PATCH", "/v1/appStoreVersionLocalizations/" + s.locale, {
          data: {
            type: "appStoreVersionLocalizations",
            id: s.locale,
            attributes: { promotionalText: s.desiredCopy },
          },
        });
        ensure((await getCopy(s.locale)) === s.desiredCopy, "Copy update is unconfirmed");
        s.copy = s.desiredCopy;
        finish();
      }
      const result = await refresh();
      ensure(
        result.inventoryMatchesReceipt &&
          result.desiredOrderMatches &&
          result.copyMatches &&
          result.allAssetsReady &&
          !s.pending,
        "Listing verification failed",
      );
      return result;
    }
    ensure(
      s.originalReview && s.withdrawn,
      "Resubmit only supports an authorized same-build replacement",
    );
    ensure(
      !nextEdit(s.changes, s.current) && copy === s.desiredCopy,
      "Apply and verify all changes before resubmitting",
    );
    const verifyQueued = async () => {
      const active = (await submissions(view)).ours;
      ensure(
        active &&
          active.id === s.draft &&
          active.versionId === s.version &&
          locked.includes(active.state) &&
          (await items(active.id, s.version)) === 1 &&
          locked.includes(await targetState(s)),
        "Submission not yet confirmed. Check status.",
      );
      s.submitted = true;
      finish();
      return refresh();
    };
    if (s.submitted || (ours && locked.includes(ours.state))) return verifyQueued();
    if (!s.draft) {
      ensure(!ours, "Unexpected review draft. Inspect before continuing.");
      ensure(editable.includes(await targetState(s)), "Version is no longer editable");
      begin({ kind: "draft" });
      const { data } = await request("POST", reviewPath, {
        data: {
          type: "reviewSubmissions",
          attributes: { platform: view.target.platform },
          relationships: { app: { data: { type: "apps", id: view.target.appId } } },
        },
      });
      ensure(data && !Array.isArray(data) && data.id, "Draft creation is unconfirmed");
      s.draft = data.id;
      finish();
    }
    const id = s.draft;
    const draft = (await submissions(view)).ours;
    ensure(
      draft?.id === id &&
        draft.state === "READY_FOR_REVIEW" &&
        (!draft.versionId || draft.versionId === s.version),
      "Draft does not match the intended submission",
    );
    if ((await items(id, s.version)) === 0) {
      ensure(!s.linked, "Previously attached review item was removed");
      begin({ kind: "item" });
      await request("POST", "/v1/reviewSubmissionItems", {
        data: {
          type: "reviewSubmissionItems",
          relationships: {
            reviewSubmission: { data: { type: "reviewSubmissions", id } },
            appStoreVersion: { data: { type: "appStoreVersions", id: s.version } },
          },
        },
      });
    }
    ensure((await items(id, s.version)) === 1, "Version not linked to the draft");
    if (!s.linked) {
      s.linked = true;
      finish();
    }
    const final = await refresh();
    ensure(
      final.inventoryMatchesReceipt &&
        final.copyMatches &&
        final.allAssetsReady &&
        final.submission?.id === id &&
        final.submission.state === "READY_FOR_REVIEW" &&
        [...editable, "READY_FOR_REVIEW"].includes(await targetState(s)) &&
        (await items(id, s.version)) === 1,
      "Draft, media or build changed before submission",
    );
    begin({ kind: "submit" });
    await request("PATCH", reviewPath + "/" + id, {
      data: { type: "reviewSubmissions", id, attributes: { submitted: true } },
    });
    return verifyQueued();
  } finally {
    if (handle !== undefined) {
      closeSync(handle);
      unlinkSync(lock);
    }
  }
}
export { execute };
if (import.meta.main) {
  try {
    console.log(JSON.stringify(await execute(Bun.argv.slice(2)), null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Publishing failed");
    process.exitCode = 1;
  }
}
