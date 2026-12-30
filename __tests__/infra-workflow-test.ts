import { readFileSync } from "node:fs";
import { join } from "node:path";

const workflow = readFileSync(join(__dirname, "../.github/workflows/infra.yml"), "utf8");

describe("the third-party actions of infra.yml", () => {
  it("are pinned to a commit", () => {
    const actions = workflow.match(/uses:\s*(?!actions\/)\S+/g) ?? [];
    expect(actions.map((action) => action.replace(/@[0-9a-f]{40}$/, "@commit"))).toEqual([
      "uses: hashicorp/setup-terraform@commit",
      "uses: aws-actions/configure-aws-credentials@commit",
    ]);
  });
});
