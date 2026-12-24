import { Construct } from "constructs";
import { AmplifyApp, type AmplifyAppConfig } from "@cdktn/provider-aws/lib/amplify-app";
import { AmplifyBranch, type AmplifyBranchConfig } from "@cdktn/provider-aws/lib/amplify-branch";
import {
  AmplifyDomainAssociation,
  type AmplifyDomainAssociationConfig,
} from "@cdktn/provider-aws/lib/amplify-domain-association";
import { ACCOUNT, AwsStack } from "./aws-stack";

interface LiveApp extends Omit<AmplifyAppConfig, "id"> {
  id: string;
  appId: string;
  branches?: Omit<AmplifyBranchConfig, "appId">[];
  domains?: Omit<AmplifyDomainAssociationConfig, "appId">[];
}

const SINGAPORE = "ap-southeast-1";
const GITHUB = "https://github.com/TitusEfferian";
const ROLE = `arn:aws:iam::${ACCOUNT}:role/service-role/AmplifySSRLoggingRole`;
const SPA_RULE = [{ source: "/<*>", target: "/index.html", status: "404-200" }];
const AL2_IMAGE = { _CUSTOM_IMAGE: "amplify:al2" };

const APPS: LiveApp[] = [
  {
    id: "headless-amplify",
    appId: "d18f52ufthy26x",
    name: "headless-amplify",
    repository: `${GITHUB}/headless-amplify`,
    iamServiceRoleArn: `${ROLE}-8063ea8f-3563-4de1-aadb-57c55d7ea21a`,
    cacheConfig: { type: "AMPLIFY_MANAGED_NO_COOKIES" },
    customRule: SPA_RULE,
    branches: [{ branchName: "main", stage: "PRODUCTION", framework: "Web" }],
  },
  {
    id: "testing-federate-gen-2",
    appId: "d302uycf4eux83",
    name: "testing-federate-gen-2",
    repository: `${GITHUB}/testing-federate-gen-2`,
    iamServiceRoleArn: `${ROLE}-d87ea0cf-5187-4a3f-998e-5f65045fa3f7`,
    customRule: SPA_RULE,
    branches: [{ branchName: "main", stage: "PRODUCTION", framework: "Web" }],
  },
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
    iamServiceRoleArn: `${ROLE}-3b062a82-d0fc-40a6-9ef8-849cf3a6d77c`,
    customRule: SPA_RULE,
    branches: [{ branchName: "master", stage: "PRODUCTION", framework: "Next.js - SSR" }],
  },
  {
    id: "testing-svelte",
    appId: "d1gs9445rq7bag",
    name: "testing-svelte",
    region: SINGAPORE,
    customRule: SPA_RULE,
    branches: [{ branchName: "staging", stage: "PRODUCTION" }],
  },
  {
    id: "rhychord",
    appId: "d1jncqlk5uhh6j",
    name: "rhychord",
    region: SINGAPORE,
    environmentVariables: AL2_IMAGE,
  },
  {
    id: "daftar-calon-legislatif",
    appId: "d1w990lxvmk8je",
    name: "daftar-calon-legislatif",
    region: SINGAPORE,
    environmentVariables: AL2_IMAGE,
  },
  {
    // Its production branch belongs to the CloudFormation stack amplify-fukunon-production-62840.
    id: "fukunon",
    appId: "d3n1httysyqoz7",
    name: "Fukunon",
    region: SINGAPORE,
    environmentVariables: AL2_IMAGE,
    customRule: [
      { source: "https://fukunon.com", target: "https://www.fukunon.com", status: "302" },
    ],
    domains: [
      {
        domainName: "fukunon.com",
        waitForVerification: false,
        certificateSettings: { type: "AMPLIFY_MANAGED" },
        subDomain: [
          { prefix: "", branchName: "production" },
          { prefix: "www", branchName: "production" },
        ],
      },
    ],
  },
];

export class LiveAmplifyStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    const lifecycle = { preventDestroy: true };

    for (const { id, appId, branches = [], domains = [], ...config } of APPS) {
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
      for (const domain of domains) {
        new AmplifyDomainAssociation(this, `${id}-domain`, {
          ...domain,
          appId: app.id,
          region,
          lifecycle,
        }).importFrom(`${appId}/${domain.domainName}${suffix}`);
      }
    }
  }
}
