import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { EksStack } from "../stack/eks-stack";

const CLUSTER = "playground"; // EKS writes its logs to the group with this name in it.
const OWNER_ROLE =
  "arn:aws:iam::588497192517:role/aws-reserved/sso.amazonaws.com/ap-northeast-1/AWSReservedSSO_AdministratorAccess_d15531f1a29c9d49";

describe("EksStack", () => {
  const synth = (enabled: boolean, logs: boolean) => {
    const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
    return JSON.parse(Testing.synth(new EksStack(app, "eks", { enabled, logs }), true));
  };

  // toEqual on everything, so an extra resource or setting fails too: it could cost money.
  it.each([
    { logs: true, logTypes: ["api", "audit", "authenticator"] },
    { logs: false, logTypes: [] },
  ])("creates only what the cluster needs when it's on, logs: $logs", ({ logs, logTypes }) => {
    const { terraform, ...blocks } = synth(true, logs);
    expect(blocks).toEqual({
      provider: {
        aws: [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }],
        time: [{}],
      },
      // The cluster's name and depends_on set the order to destroy in: cluster, wait, log group.
      resource: {
        aws_cloudwatch_log_group: {
          logs: { name: `/aws/eks/${CLUSTER}/cluster`, retention_in_days: 1 },
        },
        time_sleep: {
          "last-logs": {
            destroy_duration: "5m",
            triggers: { cluster: CLUSTER },
            depends_on: ["aws_cloudwatch_log_group.logs"],
          },
        },
      },
      module: {
        vpc: {
          source: "terraform-aws-modules/vpc/aws",
          version: "6.9.0",
          name: "playground",
          azs: ["ap-northeast-1a", "ap-northeast-1c"],
          public_subnets: ["10.0.0.0/20", "10.0.16.0/20"],
          map_public_ip_on_launch: true,
          public_subnet_tags: { "kubernetes.io/role/elb": "1" },
        },
        eks: {
          source: "terraform-aws-modules/eks/aws",
          version: "21.31.0",
          name: "${time_sleep.last-logs.triggers.cluster}",
          subnet_ids: "${module.vpc.public_subnets}",
          endpoint_public_access: true,
          compute_config: { enabled: true, node_pools: ["general-purpose"] },
          upgrade_policy: { support_type: "STANDARD" },
          access_entries: {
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
          encryption_config: null,
          enabled_log_types: logTypes,
          create_cloudwatch_log_group: false,
          enable_irsa: false,
          create_security_group: false,
          create_node_security_group: false,
        },
      },
    });
  });

  it("has nothing left when it's off, so the next deploy destroys everything", () => {
    const { provider, terraform, ...blocks } = synth(false, true);
    expect(blocks).toEqual({});
  });

  it("keeps the same state when it's off, or there would be nothing to destroy", () => {
    const { backend } = synth(true, true).terraform;
    expect(backend.s3.key).toBe("eks/terraform.tfstate");
    expect(synth(false, true).terraform.backend).toEqual(backend);
  });
});
