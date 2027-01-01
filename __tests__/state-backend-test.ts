import { type App, TerraformStack, Testing } from "cdktn";
import { targetVersions } from "../cdktf.json";
import { BackboneStack } from "../stack/aws/backbone-stack";
import { EksStack } from "../stack/aws/eks-stack";
import { LiveAccountStack } from "../stack/aws/live-account-stack";
import { LiveAmplifyStack } from "../stack/aws/live-amplify-stack";
import { LiveDnsStack } from "../stack/aws/live-dns-stack";
import { LiveLegacyLambdasStack } from "../stack/aws/live-legacy-lambdas-stack";
import { LiveSsoStack } from "../stack/aws/live-sso-stack";
import { ArgocdStack } from "../stack/k8s/argocd-stack";
import { NginxStack } from "../stack/k8s/nginx-stack";
import { NifiStack } from "../stack/k8s/nifi-stack";
import { addStateBackend } from "../utils/state-backend";

const createApp = () => Testing.app({ context: { targetVersions } }); // Testing doesn't read cdktf.json.
const backendOf = (stack: TerraformStack) =>
  JSON.parse(Testing.synth(stack, true)).terraform?.backend;

const off = { clusterEnabled: false, enabled: false };
const createEks = (app: App) => new EksStack(app, "eks", { enabled: false, logs: false });

describe("the state of every AWS stack", () => {
  // With another key, Terraform would find no state and create everything again.
  it.each<[string, (app: App) => TerraformStack]>([
    ["backbone", (app) => new BackboneStack(app, "backbone")],
    ["eks", createEks],
    ["live-account", (app) => new LiveAccountStack(app, "live-account")],
    ["live-amplify", (app) => new LiveAmplifyStack(app, "live-amplify")],
    ["live-dns", (app) => new LiveDnsStack(app, "live-dns")],
    ["live-legacy-lambdas", (app) => new LiveLegacyLambdasStack(app, "live-legacy-lambdas")],
    ["live-sso", (app) => new LiveSsoStack(app, "live-sso")],
    ["argocd", (app) => new ArgocdStack(app, "argocd", { eks: createEks(app), ...off })],
    ["nginx", (app) => new NginxStack(app, "nginx", { eks: createEks(app), ...off })],
    [
      "nifi",
      (app) => {
        const eks = createEks(app);
        const argocd = new ArgocdStack(app, "argocd", { eks, ...off });
        return new NifiStack(app, "nifi", { eks, argocd, argocdEnabled: false, ...off });
      },
    ],
  ])("%s", (id, create) => {
    expect(backendOf(create(createApp()))).toEqual({
      s3: {
        bucket: "titusefferian-tfstate-588497192517",
        key: `${id}/terraform.tfstate`,
        region: "ap-northeast-1",
        encrypt: true,
        use_lockfile: true,
      },
    });
  });
});

describe("addStateBackend", () => {
  const { BOOTSTRAP } = process.env;
  afterEach(() => {
    if (BOOTSTRAP === undefined) delete process.env.BOOTSTRAP;
    else process.env.BOOTSTRAP = BOOTSTRAP;
  });

  it("leaves the state on this machine with BOOTSTRAP=1", () => {
    process.env.BOOTSTRAP = "1";
    const stack = new TerraformStack(createApp(), "backbone");
    addStateBackend(stack);
    expect(backendOf(stack)).toBeUndefined();
  });
});
