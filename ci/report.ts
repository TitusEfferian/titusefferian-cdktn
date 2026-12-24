const MAX_COMMENT_BYTES = 60_000;
const WRAPPER_BYTES = 500;

export interface Run {
  commit: string;
  url: string;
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
    mode: "managed" | "data";
    change: { actions: string[]; importing?: object };
  }[];
}

export function isLive(stack: string): boolean {
  return stack.startsWith("live-");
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
    const name = line.match(/^(live-[^ ]+) {2}/);
    if (name) current = name[1];

    const changes = line.match(/Apply complete! Resources: (.+?)\.?$/);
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
  run: Run,
  tag: "<details>" | "<details open>" = "<details>",
): string {
  const shown = cutToBytes(text, maxBytes - WRAPPER_BYTES);
  const note =
    shown === text ? "" : `\n✂️ Too long for a comment. [The run](${run.url}) has the rest.\n`;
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

export function planReport(run: Run, results: PlanResult[]): string {
  const failed = results.some((result) => result.status === "failed");
  const title = failed ? "❌ Terraform plan failed" : "✅ Terraform plan";
  const columns = ["Stack", "Result", "Changes", "Deployed"];
  let markdown = heading(title, run) + table(columns, results.map(planRow));

  results.forEach((result, index) => {
    const plansLeft = results.length - index;
    const share = Math.floor((MAX_COMMENT_BYTES - Buffer.byteLength(markdown)) / plansLeft);
    const text = result.status === "planned" ? result.plan : result.error;
    markdown += details(`<code>${result.stack}</code>`, text, share, run);
  });
  return markdown;
}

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
