import { Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { LiveDnsStack } from "../stack/aws/live-dns-stack";

describe("LiveDnsStack", () => {
  const app = Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
  const stack = new LiveDnsStack(app, "live-dns");
  const { resource, module, import: imports } = JSON.parse(Testing.synth(stack, true));

  // The keys are the zone's Terraform address. If it changes, Terraform wants to replace the zone.
  it("manages only the hosted zone, which it protects, and the record for the Vercel project", () => {
    expect(resource).toEqual({
      aws_route53_zone: {
        "titusefferian-dev": expect.objectContaining({
          name: "titusefferian.dev",
          comment: "HostedZone created by Route53 Registrar",
          lifecycle: { prevent_destroy: true },
        }),
      },
      aws_route53_record: {
        "p5-geometry": {
          zone_id: "${aws_route53_zone.titusefferian-dev.zone_id}",
          name: "p5-geometry.titusefferian.dev",
          type: "CNAME",
          ttl: 300,
          records: ["3f521371f824eaa4.vercel-dns-017.com"],
        },
      },
    });
    expect(module).toBeUndefined();
  });

  it("imports only the existing zone", () => {
    expect(imports).toEqual([
      { to: "aws_route53_zone.titusefferian-dev", id: "Z0915032XZOAG0XGWHL5" },
    ]);
  });
});
