// Copyright (c) HashiCorp, Inc
// SPDX-License-Identifier: MPL-2.0
import "cdktn/lib/testing/adapters/jest"; // Load types for expect matchers
// import { Testing } from "cdktn";

const mockEksStack = jest.fn();
const mockArgocdStack = jest.fn();
const mockNginxStack = jest.fn();
const mockNifiStack = jest.fn();
const mockVercelStack = jest.fn();
jest.mock("cdktn", () => ({ App: jest.fn(() => ({ synth: jest.fn() })) }));
jest.mock("../stack/aws/backbone-stack", () => ({ BackboneStack: jest.fn() }));
jest.mock("../stack/aws/eks-stack", () => ({ EksStack: mockEksStack }));
jest.mock("../stack/aws/live-account-stack", () => ({ LiveAccountStack: jest.fn() }));
jest.mock("../stack/aws/live-amplify-stack", () => ({ LiveAmplifyStack: jest.fn() }));
jest.mock("../stack/aws/live-dns-stack", () => ({ LiveDnsStack: jest.fn() }));
jest.mock("../stack/aws/live-legacy-buckets-stack", () => ({
  LiveLegacyBucketsStack: jest.fn(),
}));
jest.mock("../stack/aws/live-sso-stack", () => ({ LiveSsoStack: jest.fn() }));
jest.mock("../stack/k8s/argocd-stack", () => ({ ArgocdStack: mockArgocdStack }));
jest.mock("../stack/k8s/nginx-stack", () => ({ NginxStack: mockNginxStack }));
jest.mock("../stack/k8s/nifi-stack", () => ({ NifiStack: mockNifiStack }));
jest.mock("../stack/vercel/vercel-stack", () => ({ VercelStack: mockVercelStack }));

describe("My CDKTN Application", () => {
  // The tests below are example tests, you can find more information at
  // https://cdktn.io/docs/test/unit-tests
  it.todo("should be tested");

  // If two were swapped, turning the cluster off could leave it running.
  // Any two switches differ in at least one row. A workload without a cluster, or NiFi without
  // Argo CD, isn't here, because its stack refuses that.
  it.each([
    { cluster: true, logs: true, argocd: true, nginx: true, nifi: true },
    { cluster: true, logs: true, argocd: false, nginx: false, nifi: false },
    { cluster: true, logs: false, argocd: true, nginx: false, nifi: false },
    { cluster: true, logs: false, argocd: false, nginx: true, nifi: false },
    { cluster: true, logs: false, argocd: true, nginx: false, nifi: true },
    { cluster: false, logs: true, argocd: false, nginx: false, nifi: false },
    { cluster: false, logs: false, argocd: false, nginx: false, nifi: false },
  ])(
    "gives each stack its own switch: cluster $cluster, logs $logs, Argo CD $argocd, nginx $nginx, NiFi $nifi",
    ({ cluster, logs, argocd, nginx, nifi }) => {
      jest.doMock("../config/toggles", () => ({
        EKS_ENABLED: cluster,
        EKS_LOGS_ENABLED: logs,
        ARGOCD_ENABLED: argocd,
        NGINX_ENABLED: nginx,
        NIFI_ENABLED: nifi,
      }));
      jest.isolateModules(() => require("../main"));
      expect(mockEksStack.mock.calls).toEqual([
        [expect.anything(), "eks", { enabled: cluster, logs }],
      ]);
      const [eks] = mockEksStack.mock.instances;
      expect(mockArgocdStack.mock.calls).toEqual([
        [expect.anything(), "argocd", { eks, clusterEnabled: cluster, enabled: argocd }],
      ]);
      expect(mockNginxStack.mock.calls).toEqual([
        [expect.anything(), "nginx", { eks, clusterEnabled: cluster, enabled: nginx }],
      ]);
      const [argocdStack] = mockArgocdStack.mock.instances;
      expect(mockNifiStack.mock.calls).toEqual([
        [
          expect.anything(),
          "nifi",
          {
            eks,
            argocd: argocdStack,
            clusterEnabled: cluster,
            argocdEnabled: argocd,
            enabled: nifi,
          },
        ],
      ]);
      // To toEqual, all mocks are equal.
      expect(mockArgocdStack.mock.calls[0][2].eks).toBe(eks);
      expect(mockNginxStack.mock.calls[0][2].eks).toBe(eks);
      expect(mockNifiStack.mock.calls[0][2].eks).toBe(eks);
      expect(mockNifiStack.mock.calls[0][2].argocd).toBe(argocdStack);
    },
  );

  // vercel.ts creates it. Here, the AWS workflow would plan it without access to Vercel.
  it("doesn't create the Vercel stack", () => {
    jest.isolateModules(() => require("../main"));
    expect(mockVercelStack).not.toHaveBeenCalled();
  });

  // Update this when you change a switch.
  it("turns the EKS cluster, its logs, Argo CD, nginx and NiFi off", () => {
    expect(jest.requireActual("../config/toggles")).toEqual({
      EKS_ENABLED: false,
      EKS_LOGS_ENABLED: false,
      ARGOCD_ENABLED: false,
      NGINX_ENABLED: false,
      NIFI_ENABLED: false,
    });
  });

  // // All Unit tests test the synthesised terraform code, it does not create real-world resources
  // describe("Unit testing using assertions", () => {
  //   it("should contain a resource", () => {
  //     // import { Image,Container } from "./.gen/providers/docker"
  //     expect(
  //       Testing.synthScope((scope) => {
  //         new MyApplicationsAbstraction(scope, "my-app", {});
  //       })
  //     ).toHaveResource(Container);

  //     expect(
  //       Testing.synthScope((scope) => {
  //         new MyApplicationsAbstraction(scope, "my-app", {});
  //       })
  //     ).toHaveResourceWithProperties(Image, { name: "ubuntu:latest" });
  //   });
  // });

  // describe("Unit testing using snapshots", () => {
  //   it("Tests the snapshot", () => {
  //     const app = Testing.app();
  //     const stack = new TerraformStack(app, "test");

  //     new TestProvider(stack, "provider", {
  //       accessKey: "1",
  //     });

  //     new TestResource(stack, "test", {
  //       name: "my-resource",
  //     });

  //     expect(Testing.synth(stack)).toMatchSnapshot();
  //   });

  //   it("Tests a combination of resources", () => {
  //     expect(
  //       Testing.synthScope((stack) => {
  //         new TestDataSource(stack, "test-data-source", {
  //           name: "foo",
  //         });

  //         new TestResource(stack, "test-resource", {
  //           name: "bar",
  //         });
  //       })
  //     ).toMatchInlineSnapshot();
  //   });
  // });

  // describe("Checking validity", () => {
  //   it("check if the produced terraform configuration is valid", () => {
  //     const app = Testing.app();
  //     const stack = new TerraformStack(app, "test");

  //     new TestDataSource(stack, "test-data-source", {
  //       name: "foo",
  //     });

  //     new TestResource(stack, "test-resource", {
  //       name: "bar",
  //     });
  //     expect(Testing.fullSynth(app)).toBeValidTerraform();
  //   });

  //   it("check if this can be planned", () => {
  //     const app = Testing.app();
  //     const stack = new TerraformStack(app, "test");

  //     new TestDataSource(stack, "test-data-source", {
  //       name: "foo",
  //     });

  //     new TestResource(stack, "test-resource", {
  //       name: "bar",
  //     });
  //     expect(Testing.fullSynth(app)).toPlanSuccessfully();
  //   });
  // });
});
