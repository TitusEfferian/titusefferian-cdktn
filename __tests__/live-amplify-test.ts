import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveAmplifyStack } from "../stack/aws/live-amplify-stack";

const ROLE = "arn:aws:iam::588497192517:role/service-role/AmplifySSRLoggingRole";

describe("LiveAmplifyStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveAmplifyStack(app, "live-amplify");
  const { resource, import: imports, ...blocks } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra setting fails too: it would change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only these resources, and protects them", () => {
    const lifecycle = { prevent_destroy: true };
    const spa = { custom_rule: [{ source: "/<*>", target: "/index.html", status: "404-200" }] };
    const github = (repo: string, role: string) => ({
      name: repo,
      repository: `https://github.com/TitusEfferian/${repo}`,
      iam_service_role_arn: `${ROLE}-${role}`,
    });
    const branch = (appId: string, name: string, framework: string) => ({
      app_id: `\${aws_amplify_app.${appId}.id}`,
      branch_name: name,
      stage: "PRODUCTION",
      framework,
    });

    expect(resource).toEqual({
      aws_amplify_app: {
        "japanese-law-ai": {
          ...github("japanese-law-ai", "4b075641-1d88-4def-8ce0-0878e6483abc"),
          ...spa,
          platform: "WEB_COMPUTE",
          lifecycle,
        },
      },
      aws_amplify_branch: {
        "japanese-law-ai-master": {
          ...branch("japanese-law-ai", "master", "Next.js - SSR"),
          lifecycle,
        },
      },
    });
  });

  it("imports the existing resources", () => {
    expect(imports).toEqual([
      { to: "aws_amplify_app.japanese-law-ai", id: "d3f8c2qe75sstx" },
      { to: "aws_amplify_branch.japanese-law-ai-master", id: "d3f8c2qe75sstx/master" },
    ]);
  });

  it("has an import for every resource, or Terraform would create it", () => {
    const addresses = Object.entries<object>(resource).flatMap(([type, resources]) =>
      Object.keys(resources).map((id) => `${type}.${id}`),
    );
    expect(imports.map(({ to }: { to: string }) => to).sort()).toEqual(addresses.sort());
  });

  // Resources without a region of their own are in this one.
  it("uses only this account and region, and has no other blocks", () => {
    const { provider, terraform, ...others } = blocks;
    expect(provider).toEqual({
      aws: [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }],
    });
    expect(Object.keys(others)).toEqual([]);
  });
});
