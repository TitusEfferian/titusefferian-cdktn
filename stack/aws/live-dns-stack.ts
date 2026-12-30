/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { Construct } from "constructs";
import { Route53Record } from "../../.gen/providers/aws/route53-record";
import { Route53Zone } from "../../.gen/providers/aws/route53-zone";
import { GEOMETRY_DOMAIN } from "../../utils/domains";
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

    new Route53Record(this, "p5-geometry", {
      zoneId: zone.zoneId,
      name: GEOMETRY_DOMAIN,
      type: "CNAME",
      ttl: 300,
      records: ["3f521371f824eaa4.vercel-dns-017.com"],
    });
  }
}
