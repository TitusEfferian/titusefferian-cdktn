import { Construct } from "constructs";
import { AmplifyApp, type AmplifyAppConfig } from "@cdktn/provider-aws/lib/amplify-app";
import { AmplifyBranch, type AmplifyBranchConfig } from "@cdktn/provider-aws/lib/amplify-branch";
import { ACCOUNT, AwsStack } from "./aws-stack";
import { addLawyerAiBackend } from "./lawyer-ai-backend";

interface LiveApp extends Omit<AmplifyAppConfig, "id"> {
  id: string;
  appId: string;
  branches: Omit<AmplifyBranchConfig, "appId">[];
}

const SINGAPORE = "ap-southeast-1";
const GITHUB = "https://github.com/TitusEfferian";
const ROLE = `arn:aws:iam::${ACCOUNT}:role/service-role/AmplifySSRLoggingRole`;
const SPA_RULE = [{ source: "/<*>", target: "/index.html", status: "404-200" }];

const APPS: LiveApp[] = [
  {
    id: "japanese-law-ai",
    appId: "d3f8c2qe75sstx",
    name: "japanese-law-ai",
    platform: "WEB_COMPUTE",
    repository: `${GITHUB}/japanese-law-ai`,
    iamServiceRoleArn: `${ROLE}-4b075641-1d88-4def-8ce0-0878e6483abc`,
    customRule: SPA_RULE,
    branches: [{ branchName: "master", stage: "PRODUCTION", framework: "Next.js - SSR" }],
  },
  {
    id: "lawyer-ai",
    appId: "d4wykndjqpzrb",
    name: "lawyer-ai",
    region: SINGAPORE,
    platform: "WEB_COMPUTE",
    repository: `${GITHUB}/lawyer-ai`,
    customRule: SPA_RULE,
    branches: [{ branchName: "master", stage: "PRODUCTION", framework: "Next.js - SSR" }],
  },
];

export class LiveAmplifyStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    const lifecycle = { preventDestroy: true };

    for (const { id, appId, branches, ...config } of APPS) {
      const { region } = config;
      const suffix = region ? `@${region}` : "";
      const app = new AmplifyApp(this, id, { ...config, lifecycle });
      app.importFrom(`${appId}${suffix}`);

      for (const branch of branches) {
        const { branchName } = branch;
        new AmplifyBranch(this, `${id}-${branchName}`, {
          ...branch,
          appId: app.id,
          region,
          lifecycle,
        }).importFrom(`${appId}/${branchName}${suffix}`);
      }
    }
    addLawyerAiBackend(this);
  }
}
