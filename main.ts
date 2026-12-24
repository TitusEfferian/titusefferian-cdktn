import { App } from "cdktn";
import { BackboneStack } from "./stack/backbone-stack";
import { LiveAccountStack } from "./stack/live-account-stack";
import { LiveDnsStack } from "./stack/live-dns-stack";

const app = new App();
new BackboneStack(app, "backbone");
new LiveAccountStack(app, "live-account");
new LiveDnsStack(app, "live-dns");
app.synth();
