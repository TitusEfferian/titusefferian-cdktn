// Runs the pod's real shell commands in a temporary folder, with small copies of the image's files.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { App } from "cdk8s";
import { NifiArgocdChart } from "../stack/k8s/nifi-chart";

// Windows has no sh on its PATH, but Git brings one.
const SYSTEM_BIN =
  process.platform === "win32"
    ? join(execFileSync("git", ["--exec-path"], { encoding: "utf8" }).trim(), "../../../usr/bin")
    : "/usr/bin";

const chart = new NifiArgocdChart(new App(), "nifi", {
  host: "nifi.example.com",
  region: "ap-northeast-1",
});
const {
  initContainers: [secrets],
  containers: [nifi],
} = chart.statefulSet.toJson().spec.template.spec;

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), "nifi-start-test-"));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 });
});

const read = (file: string) => readFileSync(join(folder, file), "utf8");
const write = (file: string, text: string) => {
  mkdirSync(dirname(join(folder, file)), { recursive: true });
  writeFileSync(join(folder, file), text, { mode: 0o755 });
};

/** Runs a container's command like Kubernetes does, but with the folder's own secrets. */
function run(container: { command: string[] }) {
  const [, flags, script] = container.command;
  const { status, stdout, stderr, error } = spawnSync(
    join(SYSTEM_BIN, "sh"),
    [flags, script.replace(/ \/secrets\//g, " secrets/")],
    {
      cwd: folder,
      encoding: "utf8",
      env: {
        PATH: join(folder, "bin") + delimiter + SYSTEM_BIN,
        NIFI_BASE_DIR: ".",
        NIFI_HOME: "nifi",
      },
      timeout: 20_000, // Jest can't stop a program that hangs.
    },
  );
  if (error) throw error;
  return { status, stdout, stderr };
}

describe("fetching the secrets", () => {
  const files = ["admin-password", "sensitive-props-key", "node-key"];
  beforeEach(() => mkdirSync(join(folder, "secrets")));

  it("asks for each secret by its name, and saves its value", () => {
    write("bin/aws", '#!/bin/sh\necho "$*" >> calls.txt\necho "the value of $4"\n');

    expect(run(secrets)).toEqual({ status: 0, stdout: "", stderr: "" });

    expect(read("calls.txt")).toBe(`\
secretsmanager get-secret-value --secret-id nifi/admin-password --query SecretString --output text
secretsmanager get-secret-value --secret-id nifi/sensitive-props-key --query SecretString --output text
secretsmanager get-secret-value --secret-id nifi/node-key --query SecretString --output text
`);
    for (const file of files) expect(read(`secrets/${file}`)).toBe(`the value of nifi/${file}\n`);
  });

  // Kubernetes then tries again. Otherwise NiFi would start with an empty secret.
  it.each(files)("fails if it can't read %s", (file) => {
    write("bin/aws", `#!/bin/sh\nif [ "$4" = nifi/${file} ]; then exit 254; fi\n`);
    expect(run(secrets).status).toBe(254);
  });
});

describe("starting NiFi", () => {
  // The name of each property, its value in NiFi 2.13.0 and the one that this pod needs.
  const properties = [
    ["nifi.flow.configuration.file", "./conf/flow.json.gz", "/data/flow/flow.json.gz"],
    ["nifi.flow.configuration.archive.enabled", "true", "true"],
    ["nifi.flow.configuration.archive.dir", "./conf/archive/", "/data/flow/archive"],
    ["nifi.bored.yield.duration", "10 millis", "1 sec"],
    ["nifi.database.directory", "./database_repository", "/data/database_repository"],
    ["nifi.flowfile.repository.directory", "./flowfile_repository", "/data/flowfile_repository"],
    [
      "nifi.content.repository.directory.default",
      "./content_repository",
      "/data/content_repository",
    ],
    ["nifi.content.repository.archive.max.usage.percentage", "90%", "50%"],
    [
      "nifi.provenance.repository.directory.default",
      "./provenance_repository",
      "/data/provenance_repository",
    ],
    ["nifi.provenance.repository.max.storage.size", "10 GB", "1 GB"],
    [
      "nifi.nar.persistence.provider.properties.directory",
      "./nar_repository",
      "/data/nar_repository",
    ],
    ["nifi.asset.manager.properties.directory", "./assets", "/data/assets"],
    [
      "nifi.connector.asset.manager.properties.directory",
      "./connector_assets",
      "/data/connector_assets",
    ],
    ["nifi.web.https.host", "localhost", "localhost"],
    ["nifi.security.keystore", "./conf/keystore.p12", ""],
    ["nifi.security.keystore.certificate", "", "/config/node.crt"],
    ["nifi.security.keystore.privateKey", "", "/secrets/node-key"],
    ["nifi.security.keystoreType", "PKCS12", "PEM"],
    ["nifi.security.keystorePasswd", "", ""],
    ["nifi.security.keyPasswd", "", ""],
    ["nifi.security.truststore", "./conf/truststore.p12", ""],
    ["nifi.security.truststore.certificate", "", "/config/node.crt"],
    ["nifi.security.truststoreType", "PKCS12", "PEM"],
    ["nifi.security.truststorePasswd", "", ""],
    ["nifi.cluster.node.connection.timeout", "5 sec", "15 secs"],
    ["nifi.cluster.node.read.timeout", "5 sec", "15 secs"],
  ];
  const stateManagement = (directory: string) =>
    `<local-provider>\n  <property name="Directory">${directory}</property>\n</local-provider>\n`;

  beforeEach(() => {
    const defaults = properties.map(([name, value]) => `${name}=${value}\n`);
    write("nifi/conf/nifi.properties", defaults.join(""));
    write("nifi/conf/state-management.xml", stateManagement("./state/local"));
    write("nifi/conf/bootstrap.conf", "java.arg.2=-Xms1g\njava.arg.3=-Xmx1g\n");
    write("secrets/sensitive-props-key", "the_key\n");
    write("secrets/admin-password", "the_password\n");
    // From the image. It doesn't complain about a property that isn't in the file.
    write(
      "scripts/common.sh",
      `prop_replace () {
  target_file=\${3:-\${nifi_props_file}}
  echo "File [\${target_file}] replacing [\${1}]"
  sed -i -e "s|^$1=.*$|$1=$2|"  \${target_file}
}
export nifi_bootstrap_file=\${NIFI_HOME}/conf/bootstrap.conf
export nifi_props_file=\${NIFI_HOME}/conf/nifi.properties
`,
    );
    write(
      "scripts/start.sh",
      `#!/bin/sh
echo "$NIFI_SENSITIVE_PROPS_KEY $SINGLE_USER_CREDENTIALS_PASSWORD" > started.txt
`,
    );
  });

  it("sets these properties, and changes nothing else", () => {
    const { status, stderr } = run(nifi);
    expect({ status, stderr }).toEqual({ status: 0, stderr: "" }); // Shows why it failed.

    expect(read("nifi/conf/nifi.properties").split("\n")).toEqual([
      ...properties.map(([name, , value]) => `${name}=${value}`),
      "",
    ]);
    expect(read("nifi/conf/state-management.xml")).toBe(stateManagement("/data/state/local"));
    expect(read("nifi/conf/bootstrap.conf")).toBe(
      "java.arg.2=-Xms1g\njava.arg.3=-Xmx1g\nmanagement.server.address=http://0.0.0.0:52020\n",
    );
  });

  it("hands the secrets to the image's own start script, but not to the log", () => {
    const { stdout, stderr } = run(nifi);
    expect(read("started.txt")).toBe("the_key the_password\n");
    expect(stdout + stderr).not.toMatch(/the_key|the_password/);
  });

  // NiFi would make up its own, which fits neither the password in AWS nor the other nodes.
  it.each(["sensitive-props-key", "admin-password"])("doesn't start without %s", (file) => {
    rmSync(join(folder, "secrets", file));
    expect(run(nifi).status).not.toBe(0);
    expect(existsSync(join(folder, "started.txt"))).toBe(false);
  });
});

describe("asking a node if it's ready", () => {
  // NiFi also answers 200 while it's connecting. If that were enough, a cluster that never forms
  // would look fine.
  it.each([
    ["CONNECTED", 0],
    ["CONNECTING", 1],
    ["DISCONNECTED", 1],
    ["DISCONNECTING", 1],
    ["NOT_CLUSTERED", 1],
    ["OFFLOADED", 1],
    ["OFFLOADING", 1],
    ["REMOVED", 1],
    ["UNKNOWN", 1],
  ])("%s exits with %s", (state, status) => {
    write("bin/curl", `#!/bin/sh\necho "$*" > calls.txt\necho "Cluster Status: ${state}"\n`);
    expect(run(nifi.readinessProbe.exec)).toEqual({ status, stdout: "", stderr: "" });
    expect(read("calls.txt")).toBe("-fsS http://localhost:52020/health/cluster\n");
  });

  it("isn't ready when NiFi doesn't answer", () => {
    write("bin/curl", "#!/bin/sh\nexit 7\n");
    expect(run(nifi.readinessProbe.exec).status).not.toBe(0);
  });
});
