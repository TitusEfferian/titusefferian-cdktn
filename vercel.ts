/* eslint-disable sonarjs/constructor-for-side-effects -- constructs register themselves in their scope */
import { App } from "cdktn";
import { VercelStack } from "./stack/vercel/vercel-stack";

const app = new App();
new VercelStack(app, "vercel");
app.synth();
