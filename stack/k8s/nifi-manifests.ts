import { App, Yaml } from "cdk8s";
import { NifiArgocdChart } from "./nifi-chart";

// Rendering must not load cdktn, so this can't import the region from the AWS stacks.
export const HOST = "nifi.titusefferian.dev";
export const REGION = "ap-northeast-1";
export const FOLDER = "manifests/nifi";

/** Returns the text of each file in FOLDER, by its name. */
export function renderNifi(): Record<string, string> {
  const chart = new NifiArgocdChart(new App(), "nifi", { host: HOST, region: REGION });
  return {
    "nifi.yaml":
      "# Made from stack/k8s/nifi-chart.ts by `npx tsx render.ts`. Don't edit it by hand.\n" +
      Yaml.stringify(...chart.toJson()),
  };
}
