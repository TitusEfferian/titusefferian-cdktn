/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Fn, Token } from "cdktn";
import { Construct } from "constructs";
import { CloudwatchLogGroup } from "../../.gen/providers/aws/cloudwatch-log-group";
import { Eks } from "../../.gen/modules/eks";
import { Vpc } from "../../.gen/modules/vpc";
import { ACCOUNT, AwsStack, REGION } from "./aws-stack";

export const CLUSTER_NAME = "playground";
const OWNER_ROLE = `arn:aws:iam::${ACCOUNT}:role/aws-reserved/sso.amazonaws.com/ap-northeast-1/AWSReservedSSO_AdministratorAccess_d15531f1a29c9d49`;

interface EksOptions {
  enabled: boolean;
  logs: boolean;
}

export class EksStack extends AwsStack {
  constructor(scope: Construct, id: string, { enabled, logs }: EksOptions) {
    super(scope, id);
    if (!enabled && !logs) return;

    const logGroup = new CloudwatchLogGroup(this, "logs", {
      name: `/aws/eks/${CLUSTER_NAME}/cluster`,
      retentionInDays: 1,
      tags: { cluster: CLUSTER_NAME },
    });
    if (!enabled) return;

    const vpc = new Vpc(this, "vpc", {
      name: CLUSTER_NAME,
      azs: [`${REGION}a`, `${REGION}c`],
      publicSubnets: ["10.0.0.0/20", "10.0.16.0/20"], // eslint-disable-line sonarjs/no-hardcoded-ip -- subnets of the VPC's own private range
      mapPublicIpOnLaunch: true,
      publicSubnetTags: { "kubernetes.io/role/elb": "1" },
    });
    new Eks(this, "eks", {
      name: Fn.lookup(logGroup.tags, "cluster"),
      subnetIds: Token.asList(vpc.publicSubnetsOutput),
      endpointPublicAccess: true,
      computeConfig: { enabled: true, node_pools: ["general-purpose"] },
      upgradePolicy: { support_type: "STANDARD" },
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
        "ci-deploy": {
          principal_arn: `arn:aws:iam::${ACCOUNT}:role/ci-deploy`,
          policy_associations: {
            admin: {
              policy_arn: "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy",
              access_scope: { type: "cluster" },
            },
          },
        },
        "ci-plan": {
          principal_arn: `arn:aws:iam::${ACCOUNT}:role/ci-plan`,
          policy_associations: {
            view: {
              policy_arn: "arn:aws:eks::aws:cluster-access-policy/AmazonEKSAdminViewPolicy",
              access_scope: { type: "cluster" },
            },
          },
        },
      },
      encryptionConfig: null,
      enabledLogTypes: logs ? ["api", "audit", "authenticator"] : [],
      createCloudwatchLogGroup: false,
      enableIrsa: false,
      createSecurityGroup: false,
      createNodeSecurityGroup: false,
    });
  }
}
