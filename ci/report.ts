// Builds the Markdown for the pull request comments. Nothing here runs a command or reads a file:
// infra.ts does that, and passes in what it found.

// GitHub rejects comments over 65,536 characters. Counting bytes is stricter: "é" has two.
const MAX_COMMENT_BYTES = 60_000;
// Kept free in every collapsible block, for what goes around the text.
const WRAPPER_BYTES = 500;

/** The commit that was planned or deployed, and the link to its run on GitHub. */
export interface Run {
  commit: string;
  url: string;
}

/** How planning one stack went. */
export type PlanResult =
  | { status: "planned"; stack: string; changes: string; plan: string }
  | { status: "failed"; stack: string; error: string };

/** How deploying one stack went. */
export type DeployResult =
  | { status: "deployed"; stack: string; changes: string }
  | { status: "unfinished"; stack: string };

/** The parts of `terraform show -json` that are used here. */
export interface TerraformPlan {
  applyable?: boolean;
  resource_changes?: {
    mode: "managed" | "data";
    change: { actions: string[]; importing?: object };
  }[];
}

/** CI deploys these stacks on every merge. The others are deployed by hand. */
export function isLive(stack: string): boolean {
  return stack.startsWith("live-");
}

/** Sums up a plan, for example "1 to add, 2 to change". */
export function summarizeChanges(plan: TerraformPlan): string {
  const changes = (plan.resource_changes ?? [])
    .filter((resource) => resource.mode === "managed") // The others are data sources: only read.
    .map((resource) => resource.change);
  const count = (actions: string) =>
    changes.filter((change) => change.actions.join("+") === actions).length;

  // An import comes on top of the action: a resource can be imported and changed at once.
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

/**
 * Finds what a deploy changed in one stack, for example "1 added, 0 changed, 0 destroyed".
 *
 * Stacks deploy at the same time, so their output is mixed in the log. cdktn puts the stack's name
 * and two spaces before each piece of output, not before each line. So a line without a name
 * belongs to the last stack named.
 */
export function appliedChanges(log: string, stack: string): string | undefined {
  let current: string | undefined;
  for (const line of log.split("\n")) {
    const name = line.match(/^(live-[^ ]+) {2}/);
    if (name) current = name[1];

    const changes = line.match(/Apply complete! Resources: (.+?)\.?$/);
    if (changes && current === stack) return changes[1];
  }
  return undefined;
}

/** The error in cdktn's log, without the stack trace after it. If there is none, the last lines. */
export function errorExcerpt(log: string): string {
  const lines = log.split(/(?<=\n)/); // Splits after each line end, so the lines keep theirs.
  const traceStart = lines.findIndex((line) => line.includes("Invoking Terraform CLI failed"));
  const beforeTrace = traceStart === -1 ? lines : lines.slice(0, traceStart);
  const errorStart = beforeTrace.findIndex((line) => /^([^ ]+ {2})?Error: /.test(line));
  const excerpt = errorStart === -1 ? lines.slice(-30) : beforeTrace.slice(errorStart);
  return excerpt.slice(0, 100).join("");
}

/** The comment on an open pull request: a table of all stacks, then the full plan of each. */
export function planReport(run: Run, results: PlanResult[]): string {
  const failed = results.some((result) => result.status === "failed");
  const title = failed ? "❌ Terraform plan failed" : "✅ Terraform plan";
  const columns = ["Stack", "Result", "Changes", "Deployed"];
  let markdown = heading(title, run) + table(columns, results.map(planRow));

  results.forEach((result, index) => {
    // Each plan may use an equal share of what the ones before it left over.
    const plansLeft = results.length - index;
    const share = Math.floor((MAX_COMMENT_BYTES - Buffer.byteLength(markdown)) / plansLeft);
    const text = result.status === "planned" ? result.plan : result.error;
    markdown += details(`<code>${result.stack}</code>`, text, share, run);
  });
  return markdown;
}

/** The comment after a merge. `error` is only there if the deploy failed. */
export function deployReport(run: Run, results: DeployResult[], error?: string): string {
  const title = error === undefined ? "✅ Deployed" : "❌ Deploy failed";
  const columns = ["Stack", "Result", "Changes"];
  let markdown = heading(title, run) + table(columns, results.map(deployRow));

  if (error !== undefined) {
    markdown += "\nAnything changed before the error stays changed.\n";
    const room = MAX_COMMENT_BYTES - Buffer.byteLength(markdown);
    markdown += details("Error", error, room, run, "<details open>");
  }
  return markdown;
}

function planRow(result: PlanResult): string[] {
  const stack = `\`${result.stack}\``;
  const deployed = isLive(result.stack) ? "CI on merge" : "by hand";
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

function heading(title: string, run: Run): string {
  return `### ${title}\n\nCommit ${run.commit} · [See the run](${run.url})\n\n`;
}

function table(columns: string[], rows: string[][]): string {
  const separator = columns.map(() => "---");
  return [columns, separator, ...rows].map((cells) => `| ${cells.join(" | ")} |\n`).join("");
}

/** A collapsible block with the text as code, cut to fit in the given number of bytes. */
function details(
  title: string,
  text: string,
  maxBytes: number,
  run: Run,
  tag: "<details>" | "<details open>" = "<details>",
): string {
  const shown = cutToBytes(text, maxBytes - WRAPPER_BYTES);
  const note =
    shown === text ? "" : `\n✂️ Too long for a comment. [The run](${run.url}) has the rest.\n`;
  // The text would end the code block early if it contained the same row of backticks.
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

/** Shortens a text to at most this many bytes, without leaving half a line at the end. */
function cutToBytes(text: string, maxBytes: number): string {
  const bytes = Buffer.from(text);
  if (bytes.length <= maxBytes) return text;
  const cut = bytes.subarray(0, maxBytes);
  return cut.subarray(0, cut.lastIndexOf("\n") + 1).toString();
}
