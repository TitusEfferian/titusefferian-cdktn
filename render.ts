import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { FOLDER, renderNifi } from "./stack/k8s/nifi-manifests";

const folder = join(__dirname, FOLDER);
rmSync(folder, { recursive: true, force: true }); // Argo CD would also deploy an old file.
mkdirSync(folder, { recursive: true });
for (const [name, text] of Object.entries(renderNifi())) writeFileSync(join(folder, name), text);
