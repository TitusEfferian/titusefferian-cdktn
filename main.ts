import { App } from "cdktn";
import { BackboneStack } from "./stack/backbone-stack";
import { LiveAccountStack } from "./stack/live-account-stack";
import { LiveAmplifyStack } from "./stack/live-amplify-stack";
import { LiveDnsStack } from "./stack/live-dns-stack";
import { LiveSsoStack } from "./stack/live-sso-stack";

const app = new App();
new BackboneStack(app, "backbone");
new LiveAccountStack(app, "live-account");
new LiveAmplifyStack(app, "live-amplify");
new LiveDnsStack(app, "live-dns");
new LiveSsoStack(app, "live-sso");
app.synth();
