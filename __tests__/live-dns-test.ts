import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveDnsStack } from "../stack/aws/live-dns-stack";

describe("LiveDnsStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveDnsStack(app, "live-dns");
  const { resource, import: imports } = JSON.parse(Testing.synth(stack, true));

  // The keys are the zone's Terraform address. If it changes, Terraform wants to replace the zone.
  it("manages only the hosted zone, and protects it", () => {
    expect(resource).toEqual({
      aws_route53_zone: {
        "titusefferian-dev": expect.objectContaining({
          name: "titusefferian.dev",
          comment: "HostedZone created by Route53 Registrar",
          lifecycle: { prevent_destroy: true },
        }),
      },
    });
  });

  it("imports the existing zone", () => {
    expect(imports).toEqual([
      { to: "aws_route53_zone.titusefferian-dev", id: "Z0915032XZOAG0XGWHL5" },
    ]);
  });
});
