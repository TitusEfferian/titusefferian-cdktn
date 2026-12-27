import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { EksStack } from "../stack/aws/eks-stack";

const CLUSTER = "playground"; // EKS writes its logs to the group with this name in it.
const OWNER_ROLE =
  "arn:aws:iam::588497192517:role/aws-reserved/sso.amazonaws.com/ap-northeast-1/AWSReservedSSO_AdministratorAccess_d15531f1a29c9d49";

describe("EksStack", () => {
  const synth = (enabled: boolean, logs: boolean) => {
    const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
    return JSON.parse(Testing.synth(new EksStack(app, "eks", { enabled, logs }), true));
  };

  const provider = {
    aws: [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }],
  };
  // One object for every state, because cleanup step 1 must leave it exactly as it is.
  const logGroup = {
    aws_cloudwatch_log_group: {
      logs: {
        name: `/aws/eks/${CLUSTER}/cluster`,
        retention_in_days: 1,
        tags: { cluster: CLUSTER },
      },
    },
  };
  const on = (logTypes: string[]) => ({
    provider,
    resource: logGroup,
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
        name: "${aws_cloudwatch_log_group.logs.tags.cluster}",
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
          "ci-deploy": {
            principal_arn: "arn:aws:iam::588497192517:role/ci-deploy",
            policy_associations: {
              admin: {
                policy_arn: "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy",
                access_scope: { type: "cluster" },
              },
            },
          },
          "ci-plan": {
            principal_arn: "arn:aws:iam::588497192517:role/ci-plan",
            policy_associations: {
              view: {
                policy_arn: "arn:aws:eks::aws:cluster-access-policy/AmazonEKSAdminViewPolicy",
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

  // toEqual on everything, so an extra resource or setting fails too: it could cost money.
  it.each([
    ["on, with logs", true, true, on(["api", "audit", "authenticator"])],
    ["on, without logs", true, false, on([])],
    ["cleanup step 1: only the log group is left", false, true, { provider, resource: logGroup }],
    ["cleanup step 2: nothing is left", false, false, { provider }],
  ])("%s (EKS_ENABLED = %s, EKS_LOGS_ENABLED = %s)", (_name, enabled, logs, expected) => {
    const { terraform, ...blocks } = synth(enabled, logs);
    expect(blocks).toEqual(expected);
  });

  // Without the same state there's nothing to destroy, and without the same providers no way to.
  it("keeps the same state and required providers in every step", () => {
    const { terraform } = synth(true, true);
    expect(terraform.backend.s3.key).toBe("eks/terraform.tfstate");
    expect(synth(false, true).terraform).toEqual(terraform);
    expect(synth(false, false).terraform).toEqual(terraform);
  });
});
