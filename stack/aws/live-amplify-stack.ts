import { Construct } from "constructs";
import { AmplifyApp, type AmplifyAppConfig } from "../../.gen/providers/aws/amplify-app";
import { AmplifyBranch, type AmplifyBranchConfig } from "../../.gen/providers/aws/amplify-branch";
import { ACCOUNT, AwsStack } from "./aws-stack";

interface LiveApp extends Omit<AmplifyAppConfig, "id" | "region"> {
  id: string;
  appId: string;
  branches: Omit<AmplifyBranchConfig, "appId">[];
}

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
];

export class LiveAmplifyStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    const lifecycle = { preventDestroy: true };

    for (const { id, appId, branches, ...config } of APPS) {
      const app = new AmplifyApp(this, id, { ...config, lifecycle });
      app.importFrom(appId);

      for (const branch of branches) {
        const { branchName } = branch;
        new AmplifyBranch(this, `${id}-${branchName}`, {
          ...branch,
          appId: app.id,
          lifecycle,
        }).importFrom(`${appId}/${branchName}`);
      }
    }
  }
}
