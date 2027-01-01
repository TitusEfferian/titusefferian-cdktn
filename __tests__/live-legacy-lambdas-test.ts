import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveLegacyLambdasStack } from "../stack/aws/live-legacy-lambdas-stack";

const SINGAPORE = "ap-southeast-1";

// Written out once more, so that a change to the stack's list fails here.
const SUFFIXES = [
  "0147a3f9",
  "01968f3d",
  "032a3381",
  "186f313b",
  "26514e94",
  "27f38c0b",
  "2b2edb1e",
  "31040ab5",
  "39601446",
  "44203fc3",
  "44764eb9",
  "4e1372ee",
  "55a42e7c",
  "671dbb34",
  "6fbfb9dc",
  "76bf4c12",
  "7cb5f0b1",
  "7dd5a2a1",
  "8053e4c0",
  "a4535fcc",
  "aebb7b3d",
  "b0ee392d",
  "b4740e23",
  "b4b1f141",
  "b9b85b21",
  "c0d67937",
  "ee42cbd5",
  "f935f597",
  "fd88ebdd",
  "fde90736",
  "ff2b2d37",
];
const KINDS = [
  "define-auth-challenge",
  "create-auth-challenge",
  "custom-message",
  "verify-auth-challenge",
];
// This role is already gone from IAM, so it can't be imported.
const NO_ROLE = "aebb7b3d";
const WITH_ROLE = SUFFIXES.filter((suffix) => suffix !== NO_ROLE);

const roleName = (suffix: string) => `amplify-login-lambda-${suffix}`;
const functionNames = (suffix: string) => KINDS.map((kind) => `amplify-login-${kind}-${suffix}`);
const lifecycle = { prevent_destroy: true, ignore_changes: "all" };

describe("LiveLegacyLambdasStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveLegacyLambdasStack(app, "live-legacy-lambdas");
  const synth = Testing.synth(stack, true);
  const { resource, import: imports, ...blocks } = JSON.parse(synth);

  // toEqual on the whole object, so an extra setting fails too: it could change AWS.
  // The keys are the Terraform addresses. If one changes, Terraform wants to replace the resource.
  it("manages only these resources, and protects them", () => {
    const lambda = (name: string, suffix: string) => ({
      function_name: name,
      region: SINGAPORE,
      role:
        suffix === NO_ROLE
          ? `arn:aws:iam::588497192517:role/${roleName(suffix)}`
          : `\${aws_iam_role.${roleName(suffix)}.arn}`,
      s3_bucket: "IGNORED_placeholder",
      s3_key: "IGNORED_placeholder",
      lifecycle,
    });
    const role = (suffix: string) => ({
      name: roleName(suffix),
      assume_role_policy: JSON.stringify({
        Version: "2012-10-17",
        Statement: [
          {
            Effect: "Allow",
            Principal: { Service: "lambda.amazonaws.com" },
            Action: "sts:AssumeRole",
          },
        ],
      }),
      lifecycle,
    });
    const policy = (suffix: string) => ({
      name: "Amplify-backend",
      role: `\${aws_iam_role.${roleName(suffix)}.name}`,
      policy: JSON.stringify({
        Version: "2012-10-17",
        Statement: [{ Effect: "Deny", Action: "*", Resource: "*" }],
      }),
      lifecycle,
    });

    expect(resource).toEqual({
      aws_lambda_function: Object.fromEntries(
        SUFFIXES.flatMap((suffix) =>
          functionNames(suffix).map((name) => [name, lambda(name, suffix)])
        )
      ),
      aws_iam_role: Object.fromEntries(WITH_ROLE.map((suffix) => [roleName(suffix), role(suffix)])),
      aws_iam_role_policy: Object.fromEntries(
        WITH_ROLE.map((suffix) => [`policy-${roleName(suffix)}`, policy(suffix)])
      ),
    });
  });

  it("has 124 functions, 30 roles and 30 policies", () => {
    expect(new Set(SUFFIXES).size).toBe(31);
    expect(Object.keys(resource.aws_lambda_function)).toHaveLength(124);
    expect(Object.keys(resource.aws_iam_role)).toHaveLength(30);
    expect(Object.keys(resource.aws_iam_role_policy)).toHaveLength(30);
  });

  it("imports the existing resources: the functions from Singapore, and IAM without a region", () => {
    const expected = SUFFIXES.flatMap((suffix) => [
      ...(suffix === NO_ROLE
        ? []
        : [
            { to: `aws_iam_role.${roleName(suffix)}`, id: roleName(suffix) },
            {
              to: `aws_iam_role_policy.policy-${roleName(suffix)}`,
              id: `${roleName(suffix)}:Amplify-backend`,
            },
          ]),
      ...functionNames(suffix).map((name) => ({
        to: `aws_lambda_function.${name}`,
        id: `${name}@${SINGAPORE}`,
      })),
    ]);
    expect(expected).toHaveLength(184);
    expect(imports).toEqual(expected);

    expect(imports).toContainEqual({
      to: "aws_lambda_function.amplify-login-custom-message-fde90736",
      id: "amplify-login-custom-message-fde90736@ap-southeast-1",
    });
    expect(imports).toContainEqual({
      to: "aws_iam_role.amplify-login-lambda-0147a3f9",
      id: "amplify-login-lambda-0147a3f9",
    });
    expect(imports).toContainEqual({
      to: "aws_iam_role_policy.policy-amplify-login-lambda-ff2b2d37",
      id: "amplify-login-lambda-ff2b2d37:Amplify-backend",
    });
  });

  it("has an import for every resource, or Terraform would create it", () => {
    const addresses = Object.entries<object>(resource).flatMap(([type, resources]) =>
      Object.keys(resources).map((id) => `${type}.${id}`)
    );
    expect(imports.map(({ to }: { to: string }) => to).sort()).toEqual(addresses.sort());
  });

  it("imports the four functions of the role that is gone, but not that role", () => {
    const name = roleName(NO_ROLE);
    expect(resource.aws_iam_role[name]).toBeUndefined();
    expect(resource.aws_iam_role_policy[`policy-${name}`]).toBeUndefined();
    expect(imports.filter(({ id }: { id: string }) => id.startsWith(name))).toEqual([]);
    for (const fn of functionNames(NO_ROLE)) {
      expect(resource.aws_lambda_function[fn].role).toBe(`arn:aws:iam::588497192517:role/${name}`);
    }
  });

  // Those functions belong to the Amplify app that is in use.
  it("leaves the functions of the live Amplify app alone", () => {
    expect(synth).not.toContain("dkftiowiuvvqx");
    expect(synth).not.toContain("amplify-dk");
    for (const name of Object.keys(resource.aws_lambda_function)) {
      expect(name).toMatch(
        /^amplify-login-(define-auth-challenge|create-auth-challenge|custom-message|verify-auth-challenge)-[0-9a-f]{8}$/
      );
    }
  });

  // The values in the code are placeholders. Without ignore_changes, the deploy would apply them.
  it("ignores every change, and refuses to destroy while the code is there", () => {
    const resources = Object.values<Record<string, Record<string, unknown>>>(resource).flatMap(
      (byId) => Object.values(byId)
    );
    expect(resources).toHaveLength(184);
    for (const each of resources) expect(each.lifecycle).toEqual(lifecycle);
  });

  // With skip_destroy, Terraform would only forget the function. Runtime and handler come from AWS.
  it("sets nothing on a function that keeps it, or that the provider could refuse", () => {
    for (const fn of Object.values<Record<string, unknown>>(resource.aws_lambda_function)) {
      expect(fn.skip_destroy).toBeUndefined();
      expect(fn.runtime).toBeUndefined();
      expect(fn.handler).toBeUndefined();
      expect(fn.filename).toBeUndefined();
    }
  });

  // The provider's region is Tokyo, where none of these functions are.
  it("gives every function its region, and IAM none", () => {
    for (const fn of Object.values<Record<string, unknown>>(resource.aws_lambda_function)) {
      expect(fn.region).toBe(SINGAPORE);
    }
    for (const type of ["aws_iam_role", "aws_iam_role_policy"]) {
      for (const each of Object.values<Record<string, unknown>>(resource[type])) {
        expect(each.region).toBeUndefined();
      }
    }
  });

  // IAM refuses to delete a role that still has a policy. The reference makes Terraform destroy it first.
  it("ties each policy and function to its role", () => {
    for (const suffix of WITH_ROLE) {
      const name = roleName(suffix);
      expect(resource.aws_iam_role_policy[`policy-${name}`].role).toBe(
        `\${aws_iam_role.${name}.name}`
      );
      for (const fn of functionNames(suffix)) {
        expect(resource.aws_lambda_function[fn].role).toBe(`\${aws_iam_role.${name}.arn}`);
      }
    }
  });

  // cdktn garbles the longer one in its log, and ci/report.ts then leaves the line out.
  it("has no ID that is another one plus a dash", () => {
    const ids = Object.values<object>(resource).flatMap((byId) => Object.keys(byId));
    expect(new Set(ids).size).toBe(184);
    for (const id of ids) {
      expect(ids.filter((other) => other.startsWith(`${id}-`))).toEqual([]);
    }
  });

  it("uses only this account, and has no other blocks", () => {
    const { provider, terraform, ...others } = blocks;
    expect(provider).toEqual({
      aws: [{ region: "ap-northeast-1", allowed_account_ids: ["588497192517"] }],
    });
    expect(Object.keys(others)).toEqual([]);
  });

  it("keeps its state under its own key", () => {
    expect(blocks.terraform.backend).toEqual({
      s3: {
        bucket: "titusefferian-tfstate-588497192517",
        key: "live-legacy-lambdas/terraform.tfstate",
        region: "ap-northeast-1",
        encrypt: true,
        use_lockfile: true,
      },
    });
  });
});
