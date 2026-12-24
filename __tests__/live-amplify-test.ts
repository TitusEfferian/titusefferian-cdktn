import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveAmplifyStack } from "../stack/live-amplify-stack";

const ROLE = "arn:aws:iam::588497192517:role/service-role/AmplifySSRLoggingRole";

describe("LiveAmplifyStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveAmplifyStack(app, "live-amplify");
  const { resource, import: imports } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra setting fails too: it would change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only these apps, branches and domain, and protects them", () => {
    const lifecycle = { prevent_destroy: true };
    const singapore = { lifecycle, region: "ap-southeast-1" };
    const spa = { custom_rule: [{ source: "/<*>", target: "/index.html", status: "404-200" }] };
    const al2 = { environment_variables: { _CUSTOM_IMAGE: "amplify:al2" } };
    const github = (repo: string, role: string) => ({
      name: repo,
      repository: `https://github.com/TitusEfferian/${repo}`,
      iam_service_role_arn: `${ROLE}-${role}`,
    });
    const branch = (appId: string, name: string, framework?: string) => ({
      app_id: `\${aws_amplify_app.${appId}.id}`,
      branch_name: name,
      stage: "PRODUCTION",
      ...(framework && { framework }),
    });

    expect(resource).toEqual({
      aws_amplify_app: {
        "headless-amplify": {
          ...github("headless-amplify", "8063ea8f-3563-4de1-aadb-57c55d7ea21a"),
          ...spa,
          cache_config: { type: "AMPLIFY_MANAGED_NO_COOKIES" },
          lifecycle,
        },
        "testing-federate-gen-2": {
          ...github("testing-federate-gen-2", "d87ea0cf-5187-4a3f-998e-5f65045fa3f7"),
          ...spa,
          lifecycle,
        },
        "japanese-law-ai": {
          ...github("japanese-law-ai", "4b075641-1d88-4def-8ce0-0878e6483abc"),
          ...spa,
          platform: "WEB_COMPUTE",
          lifecycle,
        },
        "lawyer-ai": {
          ...github("lawyer-ai", "3b062a82-d0fc-40a6-9ef8-849cf3a6d77c"),
          ...spa,
          platform: "WEB_COMPUTE",
          ...singapore,
        },
        "testing-svelte": { name: "testing-svelte", ...spa, ...singapore },
        rhychord: { name: "rhychord", ...al2, ...singapore },
        "daftar-calon-legislatif": { name: "daftar-calon-legislatif", ...al2, ...singapore },
        fukunon: {
          name: "Fukunon",
          ...al2,
          custom_rule: [
            { source: "https://fukunon.com", target: "https://www.fukunon.com", status: "302" },
          ],
          ...singapore,
        },
      },
      aws_amplify_branch: {
        "headless-amplify-main": { ...branch("headless-amplify", "main", "Web"), lifecycle },
        "testing-federate-gen-2-main": {
          ...branch("testing-federate-gen-2", "main", "Web"),
          lifecycle,
        },
        "japanese-law-ai-master": {
          ...branch("japanese-law-ai", "master", "Next.js - SSR"),
          lifecycle,
        },
        "lawyer-ai-master": { ...branch("lawyer-ai", "master", "Next.js - SSR"), ...singapore },
        "testing-svelte-staging": { ...branch("testing-svelte", "staging"), ...singapore },
      },
      aws_amplify_domain_association: {
        "fukunon-domain": {
          app_id: "${aws_amplify_app.fukunon.id}",
          domain_name: "fukunon.com",
          wait_for_verification: false,
          certificate_settings: { type: "AMPLIFY_MANAGED" },
          sub_domain: [
            { prefix: "", branch_name: "production" },
            { prefix: "www", branch_name: "production" },
          ],
          ...singapore,
        },
      },
    });
  });

  it("imports the existing resources", () => {
    expect(imports).toEqual([
      { to: "aws_amplify_app.headless-amplify", id: "d18f52ufthy26x" },
      { to: "aws_amplify_branch.headless-amplify-main", id: "d18f52ufthy26x/main" },
      { to: "aws_amplify_app.testing-federate-gen-2", id: "d302uycf4eux83" },
      { to: "aws_amplify_branch.testing-federate-gen-2-main", id: "d302uycf4eux83/main" },
      { to: "aws_amplify_app.japanese-law-ai", id: "d3f8c2qe75sstx" },
      { to: "aws_amplify_branch.japanese-law-ai-master", id: "d3f8c2qe75sstx/master" },
      { to: "aws_amplify_app.lawyer-ai", id: "d4wykndjqpzrb@ap-southeast-1" },
      { to: "aws_amplify_branch.lawyer-ai-master", id: "d4wykndjqpzrb/master@ap-southeast-1" },
      { to: "aws_amplify_app.testing-svelte", id: "d1gs9445rq7bag@ap-southeast-1" },
      {
        to: "aws_amplify_branch.testing-svelte-staging",
        id: "d1gs9445rq7bag/staging@ap-southeast-1",
      },
      { to: "aws_amplify_app.rhychord", id: "d1jncqlk5uhh6j@ap-southeast-1" },
      { to: "aws_amplify_app.daftar-calon-legislatif", id: "d1w990lxvmk8je@ap-southeast-1" },
      { to: "aws_amplify_app.fukunon", id: "d3n1httysyqoz7@ap-southeast-1" },
      {
        to: "aws_amplify_domain_association.fukunon-domain",
        id: "d3n1httysyqoz7/fukunon.com@ap-southeast-1",
      },
    ]);
  });
});
