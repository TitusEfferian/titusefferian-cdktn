import { Token } from "cdktn";
import { Construct } from "constructs";
import { Eks } from "../.gen/modules/eks";
import { Vpc } from "../.gen/modules/vpc";
import { ACCOUNT, AwsStack, REGION } from "./aws-stack";

const NAME = "playground";
const OWNER_ROLE = `arn:aws:iam::${ACCOUNT}:role/aws-reserved/sso.amazonaws.com/ap-northeast-1/AWSReservedSSO_AdministratorAccess_d15531f1a29c9d49`;

interface LiveEksOptions {
  enabled: boolean;
}

export class LiveEksStack extends AwsStack {
  constructor(scope: Construct, id: string, { enabled }: LiveEksOptions) {
    super(scope, id);
    // Not in main.ts: CI only deploys stacks that exist, so it would never destroy a skipped one.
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
      name: NAME,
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
      // Logs cost money, and EKS can recreate the group after a destroy, so the next create fails.
      enabledLogTypes: [],
      createCloudwatchLogGroup: false,
      enableIrsa: false,
      createSecurityGroup: false,
      createNodeSecurityGroup: false,
    });
  }
}
