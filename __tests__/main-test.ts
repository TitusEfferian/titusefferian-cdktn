// Copyright (c) HashiCorp, Inc
// SPDX-License-Identifier: MPL-2.0
import "cdktn/lib/testing/adapters/jest"; // Load types for expect matchers
// import { Testing } from "cdktn";

const mockEksStack = jest.fn();
const mockNginxStack = jest.fn();
jest.mock("cdktn", () => ({ App: jest.fn(() => ({ synth: jest.fn() })) }));
jest.mock("../stack/aws/backbone-stack", () => ({ BackboneStack: jest.fn() }));
jest.mock("../stack/aws/eks-stack", () => ({ EksStack: mockEksStack }));
jest.mock("../stack/aws/live-account-stack", () => ({ LiveAccountStack: jest.fn() }));
jest.mock("../stack/aws/live-amplify-stack", () => ({ LiveAmplifyStack: jest.fn() }));
jest.mock("../stack/aws/live-dns-stack", () => ({ LiveDnsStack: jest.fn() }));
jest.mock("../stack/aws/live-sso-stack", () => ({ LiveSsoStack: jest.fn() }));
jest.mock("../stack/k8s/nginx-stack", () => ({ NginxStack: mockNginxStack }));

describe("My CDKTN Application", () => {
  // The tests below are example tests, you can find more information at
  // https://cdktn.io/docs/test/unit-tests
  it.todo("should be tested");

  // If two were swapped, turning the cluster off could leave it running.
  // Every combination but nginx without a cluster, which NginxStack refuses.
  it.each([
    [true, true, true],
    [true, true, false],
    [true, false, true],
    [true, false, false],
    [false, true, false],
    [false, false, false],
  ])(
    "creates the EKS and nginx stacks, EKS_ENABLED = %s, EKS_LOGS_ENABLED = %s, NGINX_ENABLED = %s",
    (cluster, logs, nginx) => {
      jest.doMock("../config/toggles", () => ({
        EKS_ENABLED: cluster,
        EKS_LOGS_ENABLED: logs,
        NGINX_ENABLED: nginx,
      }));
      jest.isolateModules(() => require("../main"));
      expect(mockEksStack.mock.calls).toEqual([
        [expect.anything(), "eks", { enabled: cluster, logs }],
      ]);
      const [eks] = mockEksStack.mock.instances;
      expect(mockNginxStack.mock.calls).toEqual([
        [expect.anything(), "nginx", { eks, clusterEnabled: cluster, enabled: nginx }],
      ]);
      expect(mockNginxStack.mock.calls[0][2].eks).toBe(eks); // To toEqual, all mocks are equal.
    },
  );

  // Update this when you change a switch.
  it("turns the EKS cluster and its logs on, and nginx off", () => {
    jest.dontMock("../config/toggles"); // The tests above mock it.
    jest.isolateModules(() => require("../main"));
    expect(mockEksStack.mock.calls).toEqual([[expect.anything(), "eks", { enabled: true, logs: true }]]);
    expect(mockNginxStack.mock.calls).toEqual([
      [expect.anything(), "nginx", { eks: expect.anything(), clusterEnabled: true, enabled: false }],
    ]);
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
