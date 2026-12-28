import { TerraformStack } from "cdktn";
import { Construct } from "constructs";
import { Project } from "../../.gen/providers/vercel/project";
import { ProjectDeploymentRetention } from "../../.gen/providers/vercel/project-deployment-retention";
import { ProjectDomain } from "../../.gen/providers/vercel/project-domain";
import { VercelProvider } from "../../.gen/providers/vercel/provider";
import { addStateBackend } from "../state-backend";

// Vercel's docs say that these IDs aren't secret.
const TEAM_ID = "team_LZLj9HlRCNBUcO6DR5PKLJkt";
const PROJECT_ID = "prj_SpjnI45ceAx2AZ4vB20w9gnTym4F";
const IMPORT_ID = `${TEAM_ID}/${PROJECT_ID}`;

const DOMAINS = {
  "default-domain": "p5-okumura-geometry-visualization.vercel.app",
  "short-domain": "p5-geometry-visualization.vercel.app",
};

// Only the settings: the site itself is deployed with the Vercel CLI.
export class VercelStack extends TerraformStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    // The team belongs only here. A teamId on a resource can make Terraform replace it.
    new VercelProvider(this, "vercel", { team: TEAM_ID });
    addStateBackend(this);
    const lifecycle = { preventDestroy: true };

    const project = new Project(this, "geometry-visualization", {
      name: "p5-okumura-geometry-visualization",
      framework: "vite",
      outputDirectory: "dist/client",
      nodeVersion: "24.x",
      // Vercel's API calls this all_except_custom_domains.
      vercelAuthentication: { deploymentType: "standard_protection_new" },
      lifecycle,
    });
    project.importFrom(IMPORT_ID);

    for (const [domainId, domain] of Object.entries(DOMAINS)) {
      new ProjectDomain(this, domainId, { projectId: project.id, domain, lifecycle }).importFrom(
        `${IMPORT_ID}/${domain}`,
      );
    }

    // All four, because the provider's defaults differ. 1m is 30 days.
    new ProjectDeploymentRetention(this, "deployment-retention", {
      projectId: project.id,
      expirationPreview: "1m",
      expirationProduction: "1m",
      expirationCanceled: "1m",
      expirationErrored: "1m",
    }).importFrom(IMPORT_ID);
  }
}
