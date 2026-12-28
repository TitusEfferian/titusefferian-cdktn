import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { VercelStack } from "../stack/vercel/vercel-stack";

const TEAM = "team_LZLj9HlRCNBUcO6DR5PKLJkt";
const PROJECT = `${TEAM}/prj_SpjnI45ceAx2AZ4vB20w9gnTym4F`;

describe("VercelStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new VercelStack(app, "vercel");
  const { resource, import: imports, ...blocks } = JSON.parse(Testing.synth(stack, true));

  // toEqual on the whole object, so an extra setting fails too: it would change Vercel.
  // A team_id is one of those. It could make Terraform replace the project.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only these resources, and protects the project and its domains", () => {
    const lifecycle = { prevent_destroy: true };
    const project_id = "${vercel_project.geometry-visualization.id}";

    expect(resource).toEqual({
      vercel_project: {
        "geometry-visualization": {
          name: "p5-okumura-geometry-visualization",
          framework: "vite",
          output_directory: "dist/client",
          node_version: "24.x",
          vercel_authentication: { deployment_type: "standard_protection_new" },
          lifecycle,
        },
      },
      vercel_project_domain: {
        "default-domain": {
          project_id,
          domain: "p5-okumura-geometry-visualization.vercel.app",
          lifecycle,
        },
        "short-domain": {
          project_id,
          domain: "p5-geometry-visualization.vercel.app",
          lifecycle,
        },
      },
      vercel_project_deployment_retention: {
        "deployment-retention": {
          project_id,
          expiration_preview: "1m",
          expiration_production: "1m",
          expiration_canceled: "1m",
          expiration_errored: "1m",
        },
      },
    });
  });

  it("imports the existing resources", () => {
    expect(imports).toEqual([
      { to: "vercel_project.geometry-visualization", id: PROJECT },
      {
        to: "vercel_project_domain.default-domain",
        id: `${PROJECT}/p5-okumura-geometry-visualization.vercel.app`,
      },
      {
        to: "vercel_project_domain.short-domain",
        id: `${PROJECT}/p5-geometry-visualization.vercel.app`,
      },
      { to: "vercel_project_deployment_retention.deployment-retention", id: PROJECT },
    ]);
  });

  it("has an import for every resource, or Terraform would create it", () => {
    const addresses = Object.entries<object>(resource).flatMap(([type, resources]) =>
      Object.keys(resources).map((id) => `${type}.${id}`),
    );
    expect(imports.map(({ to }: { to: string }) => to).sort()).toEqual(addresses.sort());
  });

  // The provider block has no token, because this repo is public. CI passes one on.
  it("only uses the Vercel provider, keeps its state in S3, and has no other blocks", () => {
    expect(blocks).toEqual({
      provider: { vercel: [{ team: TEAM }] },
      terraform: {
        required_providers: { vercel: { source: "vercel/vercel", version: "5.34.0" } },
        backend: {
          s3: {
            bucket: "titusefferian-tfstate-588497192517",
            key: "vercel/terraform.tfstate",
            region: "ap-northeast-1",
            encrypt: true,
            use_lockfile: true,
          },
        },
      },
    });
  });
});
