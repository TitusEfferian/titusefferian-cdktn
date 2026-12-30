import { readFileSync } from "node:fs";
import { join } from "node:path";

const workflow = readFileSync(join(__dirname, "../.github/workflows/vercel.yml"), "utf8");

// cdktf.json names main.ts, so without these two CI would plan or deploy the AWS stacks.
describe("vercel.yml", () => {
  it("runs the Vercel app", () => {
    expect(workflow.match(/CDKTF_APP: [^#\r\n]*[^#\s]/g)).toEqual(["CDKTF_APP: npx tsx vercel.ts"]);
  });

  it("only runs the Vercel pipeline", () => {
    expect(workflow.match(/ci\/infra\.ts .*\S/g)).toEqual(['ci/infra.ts "$COMMAND" vercel']);
  });
});

describe("the paths of vercel.yml", () => {
  it("include the shared code in utils", () => {
    expect(workflow).toMatch(/paths: &paths\s+(?:- \S+\s+)*- utils\/\*\*\s/);
  });
});

describe("the third-party actions of vercel.yml", () => {
  it("are pinned to a commit", () => {
    const actions = workflow.match(/uses:\s*(?!actions\/)\S+/g) ?? [];
    expect(actions.map((action) => action.replace(/@[0-9a-f]{40}$/, "@commit"))).toEqual([
      "uses: hashicorp/setup-terraform@commit",
      "uses: aws-actions/configure-aws-credentials@commit",
    ]);
  });
});

describe("the installs of vercel.yml", () => {
  it("skip the install scripts and don't run tsc through npx", () => {
    expect(workflow.match(/npm ci.*/g)).toEqual(["npm ci --ignore-scripts"]);
    expect(workflow).not.toContain("npx tsc");
  });
});
