import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveEksStack } from "../stack/live-eks-stack";

const OWNER_ROLE =
  "arn:aws:iam::588497192517:role/aws-reserved/sso.amazonaws.com/ap-northeast-1/AWSReservedSSO_AdministratorAccess_d15531f1a29c9d49";

describe("LiveEksStack", () => {
  const synth = (enabled: boolean) => {
    const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
    return JSON.parse(Testing.synth(new LiveEksStack(app, "live-eks", { enabled }), true));
  };

  // toEqual on everything, so an extra resource or setting fails too: it could cost money.
  it("creates only the network and the cluster when it's on", () => {
    const { provider, terraform, ...blocks } = synth(true);
    expect(blocks).toEqual({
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
          name: "playground",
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
          enabled_log_types: [],
          create_cloudwatch_log_group: false,
          enable_irsa: false,
          create_security_group: false,
          create_node_security_group: false,
        },
      },
    });
  });

  it("has nothing left when it's off, so the next deploy destroys everything", () => {
    const { provider, terraform, ...blocks } = synth(false);
    expect(blocks).toEqual({});
  });

  it("keeps the same state when it's off, or there would be nothing to destroy", () => {
    const { backend } = synth(true).terraform;
    expect(backend.s3.key).toBe("live-eks/terraform.tfstate");
    expect(synth(false).terraform.backend).toEqual(backend);
  });
});
