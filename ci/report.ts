const MAX_COMMENT_BYTES = 60_000;
const WRAPPER_BYTES = 500;

// The values in these stacks can be sensitive, and this repo is public: only names may get out.
const PRIVATE_STACKS = ["live-amplify"];

const CI_STACK = "(?:eks|nginx|nifi|vercel|live-[a-z0-9-]+)";

const TYPE = "(?:aws|kubernetes|time|tls|vercel)_[a-z0-9_]+";
const ADDRESS = String.raw`(?:module\.[\w-]+(?:\[\d+\])?\.)*${TYPE}\.[\w-]+(?:\[\d+\])?`;
const RESOURCE = String.raw`(${ADDRESS})(?: \([\w-]+\))?`; // cdktn adds the construct's name.
const APPLIED = String.raw`\d+ (?:imported|added)(?:, \d+ (?:added|changed|destroyed))*`;
const SAFE_LINES = [
  String.raw`Plan: \d+ to (?:import|add)(?:, \d+ to (?:add|change|destroy))*\.`,
  String.raw`No changes\. Your infrastructure matches the configuration\.`,
  String.raw`Apply complete! Resources: ${APPLIED}\.`,
  String.raw`${RESOURCE}: (?:Importing|Creating|Modifying|Destroying)\.\.\.`,
  String.raw`${RESOURCE}: Still (?:creating|modifying|destroying)\.\.\.`,
  String.raw`${RESOURCE}: (?:Import|Creation|Modifications|Destruction) complete(?: after [\dhms]+)?`,
];
// The last part is an ID or the time so far. It may be there, but it isn't shown.
const SAFE_LINE = new RegExp(
  String.raw`^((?:(?:backbone|${CI_STACK}) {2})?(?:${SAFE_LINES.join("|")}))(?: \[.*\])?$`,
);
const FAILED_RESOURCE = new RegExp(`^ *with ${RESOURCE},$`, "gm");

export interface Run {
  commit: string;
  url: string;
  pipeline?: "Vercel"; // The AWS pipeline has no name in its titles.
}

export type PlanResult =
  | { status: "planned"; stack: string; changes: string; plan: string }
  | { status: "failed"; stack: string; error: string };

export type DeployResult =
  | { status: "deployed"; stack: string; changes: string }
  | { status: "unfinished"; stack: string };

export interface TerraformPlan {
  applyable?: boolean;
  resource_changes?: {
    address?: string;
    mode: "managed" | "data";
    change: {
      actions: string[];
      importing?: object;
      before?: Record<string, unknown> | null;
      after?: Record<string, unknown> | null;
      after_unknown?: Record<string, unknown>;
    };
  }[];
}

export function isDeployedByCi(stack: string): boolean {
  return new RegExp(`^${CI_STACK}$`).test(stack);
}

export function isPrivate(stack: string): boolean {
  return PRIVATE_STACKS.includes(stack);
}

/** Returns what may go to the public log: progress without values, and nothing for other lines. */
export function safeLine(line: string): string | undefined {
  return line.trimEnd().match(SAFE_LINE)?.[1];
}

/** Says what happens to each resource, with the names of changed attributes but no values. */
export function describeChanges(plan: TerraformPlan): string {
  const lines = ["Only names are shown, because the values can be sensitive.", ""];
  for (const { address, mode, change } of plan.resource_changes ?? []) {
    if (mode !== "managed") continue;
    const { actions, importing, before, after, after_unknown } = change;
    const steps = importing ? ["import"] : [];
    if (actions.length > 1) steps.push("replace");
    else if (actions[0] === "update") {
      const changed = Object.keys({ ...before, ...after, ...after_unknown }).filter(
        (name) =>
          JSON.stringify(before?.[name]) !== JSON.stringify(after?.[name]) ||
          JSON.stringify(after_unknown?.[name])?.includes("true"),
      );
      steps.push(`update ${changed.join(", ")}`);
    } else if (actions[0] !== "no-op") steps.push(actions[0]);
    if (steps.length > 0) lines.push(`${address}: ${steps.join(" and ")}`);
  }
  return lines.join("\n");
}

/** Names the resources that failed, without the error text. */
export function failedResources(log: string): string {
  const addresses = new Set([...log.matchAll(FAILED_RESOURCE)].map((match) => match[1]));
  return ["The error text is left out, because it can be sensitive.", ...addresses].join("\n");
}

export function summarizeChanges(plan: TerraformPlan): string {
  const changes = (plan.resource_changes ?? [])
    .filter((resource) => resource.mode === "managed")
    .map((resource) => resource.change);
  const count = (actions: string) =>
    changes.filter((change) => change.actions.join("+") === actions).length;

  const imports = changes.filter((change) => change.importing).length;
  const adds = count("create");
  const updates = count("update");
  const replacements = count("delete+create") + count("create+delete");
  const destroys = count("delete");

  const parts: string[] = [];
  if (imports) parts.push(`${imports} to import`);
  if (adds) parts.push(`${adds} to add`);
  if (updates) parts.push(`${updates} to change`);
  if (replacements) parts.push(`⚠️ **${replacements} to replace**`);
  if (destroys) parts.push(`⚠️ **${destroys} to destroy**`);

  if (parts.length > 0) return parts.join(", ");
  return plan.applyable ? "Only outputs or state" : "No changes";
}

export function appliedChanges(log: string, stack: string): string | undefined {
  let current: string | undefined;
  for (const line of log.split("\n")) {
    const name = line.match(`^(${CI_STACK}) {2}`);
    if (name) current = name[1];

    const changes = line.match(`Apply complete! Resources: (${APPLIED})\\.$`);
    if (changes && current === stack) return changes[1];
  }
  return undefined;
}

export function errorExcerpt(log: string): string {
  const lines = log.split(/(?<=\n)/);
  const traceStart = lines.findIndex((line) => line.includes("Invoking Terraform CLI failed"));
  const beforeTrace = traceStart === -1 ? lines : lines.slice(0, traceStart);
  const errorStart = beforeTrace.findIndex((line) => /^([^ ]+ {2})?Error: /.test(line));
  const excerpt = errorStart === -1 ? lines.slice(-30) : beforeTrace.slice(errorStart);
  return excerpt.slice(0, 100).join("");
}

function planRow(result: PlanResult): string[] {
  const stack = `\`${result.stack}\``;
  const deployed = isDeployedByCi(result.stack) ? "CI on merge" : "by hand";
  return result.status === "planned"
    ? [stack, "✅ Planned", result.changes, deployed]
    : [stack, "❌ Plan failed", "—", deployed];
}

function deployRow(result: DeployResult): string[] {
  const stack = `\`${result.stack}\``;
  return result.status === "deployed"
    ? [stack, "✅ Deployed", result.changes]
    : [stack, "❌ Not finished", "—"];
}

function heading(icon: string, title: string, run: Run): string {
  const name = run.pipeline ? `${run.pipeline}: ` : "";
  return `### ${icon} ${name}${title}\n\nCommit ${run.commit} · [See the run](${run.url})\n\n`;
}

function table(columns: string[], rows: string[][]): string {
  const separator = columns.map(() => "---");
  return [columns, separator, ...rows].map((cells) => `| ${cells.join(" | ")} |\n`).join("");
}

function cutToBytes(text: string, maxBytes: number): string {
  const bytes = Buffer.from(text);
  if (bytes.length <= maxBytes) return text;
  const cut = bytes.subarray(0, maxBytes);
  return cut.subarray(0, cut.lastIndexOf("\n") + 1).toString();
}

function details(
  title: string,
  text: string,
  maxBytes: number,
  tag: "<details>" | "<details open>" = "<details>",
): string {
  const shown = cutToBytes(text, maxBytes - WRAPPER_BYTES);
  const note = shown === text ? "" : "\n✂️ Too long for a comment. The rest is left out.\n";
  let fence = "```";
  while (shown.includes(fence)) fence += "`";

  return [
    "",
    `${tag}<summary>${title}</summary>`,
    "",
    fence,
    shown,
    fence,
    note,
    "</details>",
    "",
  ].join("\n");
}

/**
 * Leaves out the `object` of Kubernetes objects that are new or go away: it repeats the manifest,
 * but is far longer. All others keep theirs. Only there the plan shows what was changed by hand.
 */
export function shortenPlan(plan: string): string {
  return plan.replace(
    /^( {6}[+-] object +=) \{\n.*?\n {8}\}(?: -> null)?$/gms,
    "$1 (left out, because it repeats the manifest)",
  );
}

export function planReport(run: Run, results: PlanResult[]): string {
  const failed = results.some((result) => result.status === "failed");
  const [icon, title] = failed ? ["❌", "Terraform plan failed"] : ["✅", "Terraform plan"];
  const columns = ["Stack", "Result", "Changes", "Deployed"];
  let markdown = heading(icon, title, run) + table(columns, results.map(planRow));

  results.forEach((result, index) => {
    const plansLeft = results.length - index;
    const share = Math.floor((MAX_COMMENT_BYTES - Buffer.byteLength(markdown)) / plansLeft);
    const text = result.status === "planned" ? shortenPlan(result.plan) : result.error;
    markdown += details(`<code>${result.stack}</code>`, text, share);
  });
  return markdown;
}

export function deployReport(run: Run, results: DeployResult[], error?: string): string {
  const [icon, title] = error === undefined ? ["✅", "Deployed"] : ["❌", "Deploy failed"];
  const columns = ["Stack", "Result", "Changes"];
  let markdown = heading(icon, title, run) + table(columns, results.map(deployRow));

  if (error !== undefined) {
    markdown += "\nAnything changed before the error stays changed.\n";
    const room = MAX_COMMENT_BYTES - Buffer.byteLength(markdown);
    markdown += details("Error", error, room, "<details open>");
  }
  return markdown;
}
