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
