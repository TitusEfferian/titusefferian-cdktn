import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { App, Yaml } from "cdk8s";
import { REGION as AWS_REGION } from "../stack/aws/aws-stack";
import { NifiArgocdChart } from "../stack/k8s/nifi-chart";
import { FOLDER, HOST, REGION, renderNifi } from "../stack/k8s/nifi-manifests";

const folder = join(__dirname, "..", FOLDER);

// Argo CD deploys every file in this folder from main, and CI doesn't show that in a plan.
describe(`the files in ${FOLDER}`, () => {
  // Compares the names too, so a file that was added by hand or left over fails.
  it("are what the code makes. If not, run `npx tsx render.ts` and commit the result", () => {
    const files = readdirSync(folder, { recursive: true, encoding: "utf8" });
    const committed = files.map((name) => [name, readFileSync(join(folder, name), "utf8")]);
    expect(Object.fromEntries(committed)).toEqual(renderNifi());
  });

  it("say the same as the chart, with exactly seven objects", () => {
    const chart = new NifiArgocdChart(new App(), "nifi", { host: HOST, region: AWS_REGION });
    const objects = Object.keys(renderNifi()).flatMap((name) => Yaml.load(join(folder, name)));
    expect(objects).toHaveLength(7);
    expect(objects).toEqual(chart.toJson());
  });

  // Nothing fills these in here: Terraform never sees the text.
  it("have no value that only Terraform knows", () => {
    expect(Object.values(renderNifi()).join("\n")).not.toMatch(/[$%]\{|TfToken\[/);
  });

  it("use the region of the AWS stacks", () => {
    expect(REGION).toBe(AWS_REGION);
  });

  it("are made without cdktn, so rendering has nothing to do with Terraform", () => {
    jest.doMock("cdktn", () => {
      throw new Error("cdktn was loaded.");
    });
    jest.isolateModules(() => {
      expect(() => require("../stack/aws/aws-stack")).toThrow("cdktn was loaded.");
      expect(require("../stack/k8s/nifi-manifests").renderNifi()).toEqual(renderNifi());
    });
  });
});
