import { Construct } from "constructs";
import { Route53Zone } from "@cdktn/provider-aws/lib/route53-zone";
import { AwsStack, DNS_ZONE_ID } from "./aws-stack";

// Deployed by CI on every merge.
export class LiveDnsStack extends AwsStack {
  constructor(scope: Construct, id: string) {
    super(scope, id);
    // Don't rename "titusefferian-dev": it's the Terraform address, and a new one means a new zone.
    // The zone's own NS and SOA records are left to Route 53.
    const zone = new Route53Zone(this, "titusefferian-dev", {
      name: "titusefferian.dev",
      comment: "HostedZone created by Route53 Registrar", // Must match the live zone.
      lifecycle: { preventDestroy: true },
    });
    // Can be removed after the first deploy.
    zone.importFrom(DNS_ZONE_ID);
  }
}
