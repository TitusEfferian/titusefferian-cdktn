import { Fn, Token } from "cdktn";
import { Construct } from "constructs";
import { CloudwatchLogGroup } from "@cdktn/provider-aws/lib/cloudwatch-log-group";
import { Eks } from "../.gen/modules/eks";
import { Vpc } from "../.gen/modules/vpc";
import { ACCOUNT, AwsStack, REGION } from "./aws-stack";

const NAME = "playground";
const OWNER_ROLE = `arn:aws:iam::${ACCOUNT}:role/aws-reserved/sso.amazonaws.com/ap-northeast-1/AWSReservedSSO_AdministratorAccess_d15531f1a29c9d49`;

interface EksOptions {
  enabled: boolean;
  logs: boolean;
}

export class EksStack extends AwsStack {
  constructor(scope: Construct, id: string, { enabled, logs }: EksOptions) {
    super(scope, id);
    // Not in main.ts: CI only deploys stacks that exist, so it would never destroy a skipped one.
    if (!enabled && !logs) return;

    // Outlives the cluster on purpose: config/toggles.ts says how to clean up.
    const logGroup = new CloudwatchLogGroup(this, "logs", {
      name: `/aws/eks/${NAME}/cluster`,
      retentionInDays: 1,
      tags: { cluster: NAME },
    });
    if (!enabled) return;

    // Public subnets, because a NAT gateway costs money even when idle.
    const vpc = new Vpc(this, "vpc", {
      name: NAME,
      azs: [`${REGION}a`, `${REGION}c`],
      publicSubnets: ["10.0.0.0/20", "10.0.16.0/20"],
      mapPublicIpOnLaunch: true,
      publicSubnetTags: { "kubernetes.io/role/elb": "1" },
    });
    new Eks(this, "eks", {
      // From the log group, not NAME: this link makes Terraform create it first and delete it last.
      name: Fn.lookup(logGroup.tags, "cluster"),
      subnetIds: Token.asList(vpc.publicSubnetsOutput),
      endpointPublicAccess: true,
      computeConfig: { enabled: true, node_pools: ["general-purpose"] },
      upgradePolicy: { support_type: "STANDARD" },
      // CI creates the cluster, so without this the owner has no access to it.
      accessEntries: {
        owner: {
          principal_arn: OWNER_ROLE,
          policy_associations: {
            admin: {
              policy_arn: "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy",
              access_scope: { type: "cluster" },
            },
          },
        },
      },
      encryptionConfig: null, // Without the null, the module creates a KMS key.
      enabledLogTypes: logs ? ["api", "audit", "authenticator"] : [],
      createCloudwatchLogGroup: false,
      enableIrsa: false,
      createSecurityGroup: false,
      createNodeSecurityGroup: false,
    });
  }
}
