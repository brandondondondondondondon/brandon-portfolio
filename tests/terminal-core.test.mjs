import test from "node:test";
import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { createTerminal } from "../terminal-core.mjs";
import { SIMULATIONS } from "../apps/simulate/registry.js";

const root = JSON.parse(await readFile(new URL("../file-system/index.json", import.meta.url)));
const readJSON = async (path) => JSON.parse(await readFile(new URL(`../file-system/${path}`, import.meta.url)));

test("navigates and reads indexed JSON content", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.equal((await terminal.execute("pwd")).output, "/home/visitors");
  assert.match((await terminal.execute("ls")).output, /notebook\/.*welcome\.txt/);
  await terminal.execute("cd notebook");
  assert.equal(terminal.location(), "~/notebook");
  assert.match((await terminal.execute("cat welcome.txt")).output, /Welcome to the notebook/);
  await terminal.execute("cd ..");
  assert.equal(terminal.location(), "~");
  await terminal.execute("cd /home/visitors/notebook");
  await terminal.execute("cd ~");
  assert.equal(terminal.location(), "~");
});

test("distinguishes the filesystem root from the visitor's home", async () => {
  const terminal = createTerminal(root, readJSON);
  await terminal.execute("cd ..");
  assert.equal(terminal.location(), "/home");
  assert.equal((await terminal.execute("pwd")).output, "/home");
  await terminal.execute("cd ..");
  assert.equal(terminal.location(), "/");
  assert.equal((await terminal.execute("pwd")).output, "/");
  const rootListing = (await terminal.execute("ls")).output.split("  ");
  for (const directory of ["bin/", "boot/", "dev/", "etc/", "home/", "lib/", "lib64/", "logs/", "media/", "mnt/", "opt/", "proc/", "root/", "run/", "sbin/", "srv/", "sys/", "tmp/", "usr/", "var/"]) {
    assert.ok(rootListing.includes(directory), `missing ${directory}`);
  }
  await terminal.execute("cd ..");
  assert.equal((await terminal.execute("pwd")).output, "/");
  await terminal.execute("cd /etc");
  assert.equal(terminal.location(), "/etc");
  await terminal.execute("cd /var/log");
  assert.equal((await terminal.execute("pwd")).output, "/var/log");
  assert.equal((await terminal.execute("ls")).output, "");
  await terminal.execute("cd /logs");
  assert.equal((await terminal.execute("pwd")).output, "/logs");
  assert.equal((await terminal.execute("ls /usr")).output, "bin/  lib/  local/  sbin/  share/");
  assert.match((await terminal.execute("cat ~/welcome.txt")).output, /brandonOS/);
  await terminal.execute("cd ~/notebook");
  assert.equal((await terminal.execute("pwd")).output, "/home/visitors/notebook");
  await terminal.execute("cd");
  assert.equal((await terminal.execute("pwd")).output, "/home/visitors");
});

test("reports invalid paths and commands without changing directory", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.match((await terminal.execute("cd missing")).output, /No such file or directory/);
  assert.match((await terminal.execute("cd welcome.txt")).output, /Not a directory/);
  assert.match((await terminal.execute("cat notebook")).output, /Is a directory/);
  assert.match((await terminal.execute("ls welcome.txt/..")).output, /Not a directory/);
  assert.match((await terminal.execute("cat")).output, /missing file operand/);
  assert.match((await terminal.execute("ls a b")).output, /one path/);
  assert.match((await terminal.execute("rm welcome.txt")).output, /command not found/);
  assert.equal(terminal.location(), "~");
});

test("handles clear and reports missing or malformed content", async () => {
  const terminal = createTerminal(root, async () => { throw new Error("HTTP 404"); });
  assert.deepEqual(await terminal.execute("clear"), { output: "", clear: true });
  assert.match((await terminal.execute("cat welcome.txt")).output, /Unable to load content \(HTTP 404\)/);
  const malformed = createTerminal(root, async () => ({}));
  assert.match((await malformed.execute("cat welcome.txt")).output, /string content property/);
});

test("shows and completes application manuals", async () => {
  const terminal = createTerminal(root, readJSON);
  const manual = (await terminal.execute("man simulate")).output;
  assert.match(manual, /SYNOPSIS[\s\S]*simulate help <simulation>/);
  assert.match(manual, /--output both\|animation\|summary/);
  assert.match(manual, /simulate finance\/401k/);
  assert.match(manual, /BEHAVIOR PROFILES[\s\S]*--chart/);
  assert.equal(manual, (await terminal.execute("cat /usr/share/man/simulate.txt")).output);
  assert.match((await terminal.execute("help")).output, /man <application>/);
  assert.deepEqual(terminal.complete("ma"), { value: "man ", matches: ["man"] });
  assert.deepEqual(terminal.complete("man si"), { value: "man simulate ", matches: ["simulate"] });
  assert.deepEqual(terminal.complete("man missing"), { value: "man missing", matches: [] });
  assert.match((await terminal.execute("man")).output, /expected one manual name/);
  assert.match((await terminal.execute("man simulate extra")).output, /expected one manual name/);
  assert.match((await terminal.execute("man missing")).output, /No manual entry/);
  assert.match((await terminal.execute("man ../simulate")).output, /No manual entry/);
  const broken = createTerminal(root, async () => { throw new Error("HTTP 404"); });
  assert.match((await broken.execute("man simulate")).output, /Unable to load manual \(HTTP 404\)/);
  const malformed = createTerminal(root, async () => ({}));
  assert.match((await malformed.execute("man simulate")).output, /string content property/);
});

test("rejects malformed or unsafe index entries", () => {
  assert.throws(() => createTerminal({ type: "directory", entries: { "bad file": { type: "file", source: "file.json" } } }, readJSON), /Invalid entry name/);
  assert.throws(() => createTerminal({ type: "directory", entries: { file: { type: "file", source: "../file.json" } } }, readJSON), /Invalid file/);
  assert.throws(() => createTerminal({ type: "directory", entries: {} }, readJSON), /\/home\/visitors home directory/);
  assert.throws(() => createTerminal({ type: "directory", entries: { home: { type: "directory", entries: {} } } }, readJSON), /\/home\/visitors home directory/);
});

test("completes commands, paths and relative directories", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.deepEqual(terminal.complete("he"), { value: "help ", matches: ["help"] });
  assert.deepEqual(terminal.complete("c"), { value: "c", matches: ["cat", "cd", "clear"] });
  assert.deepEqual(terminal.complete("cd not"), { value: "cd notebook/", matches: ["notebook/"] });
  assert.deepEqual(terminal.complete("cat ~/notebook/w"), { value: "cat ~/notebook/welcome.txt ", matches: ["welcome.txt"] });
  assert.deepEqual(terminal.complete("ls /home/visitors/notebook/w"), { value: "ls /home/visitors/notebook/welcome.txt ", matches: ["welcome.txt"] });
  assert.deepEqual(terminal.complete("cd /ro"), { value: "cd /root/", matches: ["root/"] });
  assert.deepEqual(terminal.complete("cd ~"), { value: "cd ~/", matches: ["~/"] });
  assert.deepEqual(terminal.complete("cd wel"), { value: "cd wel", matches: [] });
  assert.deepEqual(terminal.complete("cat missing/w"), { value: "cat missing/w", matches: [] });
  assert.deepEqual(terminal.complete("cat welcome.txt/w"), { value: "cat welcome.txt/w", matches: [] });
  assert.deepEqual(terminal.complete("pwd extra"), { value: "pwd extra", matches: [] });
  await terminal.execute("cd notebook");
  assert.deepEqual(terminal.complete("cat ../wel"), { value: "cat ../welcome.txt ", matches: ["welcome.txt"] });
  assert.equal(terminal.location(), "~/notebook");
});

test("extends common prefixes and lists ambiguous entries", () => {
  const terminal = createTerminal({
    type: "directory",
    entries: {
      home: { type: "directory", entries: { visitors: { type: "directory", entries: {
        alpha: { type: "directory", entries: {} },
        alpine: { type: "file", source: "alpine.json" },
        ".hidden": { type: "file", source: "hidden.json" }
      } } } }
    }
  }, readJSON);
  assert.deepEqual(terminal.complete("ls a"), { value: "ls alp", matches: ["alpha/", "alpine"] });
  assert.deepEqual(terminal.complete("cd a"), { value: "cd alpha/", matches: ["alpha/"] });
  assert.deepEqual(terminal.complete("ls ."), { value: "ls .hidden ", matches: [".hidden"] });
  assert.deepEqual(terminal.complete("ls "), { value: "ls alp", matches: ["alpha/", "alpine"] });
});

test("launches shared simulations using the configured directory or an explicit path", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.equal((await terminal.execute("ls /bin")).output, "simulate");
  assert.match((await terminal.execute("cat /etc/simulate.json")).output, /\/usr\/share\/brandonos\/simulations/);
  const result = await terminal.execute("simulate physics/projectile");
  assert.equal(result.app, "simulate");
  assert.equal(result.simulation.type, "projectile");
  assert.equal(result.simulation.defaults.speed, 20);
  assert.equal(result.values.speed, 20);
  assert.deepEqual(await terminal.execute("simulate /usr/share/brandonos/simulations/physics/projectile.json"), result);
  assert.match((await terminal.execute("simulate missing")).output, /No such file or directory/);
  assert.match((await terminal.execute("simulate")).output, /missing file operand/);
  assert.match((await terminal.execute("cat /bin/simulate")).output, /Is an app/);
  assert.deepEqual(await terminal.completeSimulation("simulate phy"), { value: "simulate physics/", matches: ["physics/"] });
  assert.deepEqual(await terminal.completeSimulation("simulate physics/pro"), { value: "simulate physics/projectile ", matches: ["projectile"] });
  assert.deepEqual(await terminal.completeSimulation("simulate help physics/pro"), { value: "simulate help physics/projectile ", matches: ["projectile"] });
  assert.deepEqual(await terminal.completeSimulation("simulate physics/"), { value: "simulate physics/projectile ", matches: ["projectile"] });
  assert.match((await terminal.execute("simulate physics/freefall")).output, /No such file or directory/);
  assert.deepEqual(await terminal.completeSimulation("simulate physics/projectile.j"), { value: "simulate physics/projectile.json ", matches: ["projectile.json"] });
  assert.deepEqual(await terminal.completeSimulation("simulate /usr/share/brandonos/simulations/physics/pro"), { value: "simulate /usr/share/brandonos/simulations/physics/projectile ", matches: ["projectile"] });
  assert.deepEqual(terminal.complete("cat /usr/share/brandonos/simulations/physics/pro"), { value: "cat /usr/share/brandonos/simulations/physics/projectile.json ", matches: ["projectile.json"] });
});

test("resolves and completes explicit simulation paths relative to the current directory", async () => {
  const terminal = createTerminal(root, async (path) => {
    if (path === "etc/simulate.json") throw new Error("configuration unavailable");
    return readJSON(path);
  });
  await terminal.execute("cd /usr/share/brandonos/simulations/audio");
  assert.equal((await terminal.execute("simulate ./profile")).simulation.type, "audio-profile");
  assert.match((await terminal.execute("simulate help ../physics/projectile")).output, /--speed/);
  assert.deepEqual(await terminal.completeSimulation("simulate ../physics/pro"), {
    value: "simulate ../physics/projectile ",
    matches: ["projectile"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate ./missing/pro"), {
    value: "simulate ./missing/pro",
    matches: []
  });
  assert.match((await terminal.execute("simulate ./missing")).output, /No such file or directory/);
});

test("keeps indexed simulation definitions and registered implementations in sync", async () => {
  const terminal = createTerminal(root, readJSON);
  const { simulationDirectory } = await readJSON(root.entries.etc.entries["simulate.json"].source);
  assert.ok(simulationDirectory.startsWith("/"), "simulation directory must be absolute");
  let directory = root;
  for (const part of simulationDirectory.split("/").filter(Boolean)) {
    assert.equal(directory.type, "directory", `${part} must be inside a directory`);
    assert.ok(Object.hasOwn(directory.entries, part), `missing simulation directory component: ${part}`);
    directory = directory.entries[part];
  }
  assert.equal(directory.type, "directory");

  const indexedTypes = new Set();
  async function checkEntries(node, path) {
    for (const [name, entry] of Object.entries(node.entries)) {
      const virtualPath = `${path}/${name}`;
      if (entry.type === "directory") {
        await checkEntries(entry, virtualPath);
      } else {
        assert.equal(entry.type, "file", `${virtualPath} must be a file`);
        assert.equal(entry.format, "json", `${virtualPath} must be a JSON definition`);
        assert.ok(name.endsWith(".json"), `${virtualPath} must have a .json extension`);
        const definition = await readJSON(entry.source);
        assert.ok(Object.hasOwn(SIMULATIONS, definition.type), `${virtualPath} has an unregistered type: ${definition.type}`);
        const result = await terminal.execute(`simulate ${virtualPath}`);
        assert.equal(result.app, "simulate", `${virtualPath}: ${result.output}`);
        indexedTypes.add(definition.type);
      }
    }
  }
  await checkEntries(directory, simulationDirectory.replace(/\/+$/, ""));
  assert.deepEqual([...indexedTypes].sort(), Object.keys(SIMULATIONS).sort(), "registered types must have indexed definitions");
  for (const [type, simulation] of Object.entries(SIMULATIONS)) {
    if (simulation.renderer) {
      assert.ok(["audio", "finance", "account", "profile"].includes(simulation.renderer), `unsupported renderer for ${type}`);
      continue;
    }
    assert.equal(typeof simulation.project, "string", `missing project for ${type}`);
    await access(new URL(`../${simulation.project}`, import.meta.url)).catch((error) => {
      throw new Error(`Missing project for ${type}: ${simulation.project}`, { cause: error });
    });
  }
});

test("discovers and validates financial simulations", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.deepEqual(await terminal.completeSimulation("simulate finance/40"), {
    value: "simulate finance/401k ", matches: ["401k"]
  });
  assert.match((await terminal.execute("simulate help finance/loan")).output, /--principal/);
  const result = await terminal.execute("simulate finance/401k -c 100 -e 50 -g 0 -y 1 --output summary");
  assert.equal(result.app, "simulate");
  assert.equal(result.values.contribution, 100);
  assert.equal(result.options.output, "summary");
  assert.match((await terminal.execute("simulate finance/loan --months 1.5")).output, /whole number/);
  assert.match((await terminal.execute("simulate finance/401k --gain -1")).output, /between 0 and 30/);
  const account = await terminal.execute("simulate finance/account --file ask --project-to 120 --window 12");
  assert.equal(account.app, "simulate");
  assert.equal(account.values.window, 12);
  assert.equal(account.values["account-type"], "auto");
  const accountHelp = (await terminal.execute("simulate help finance/account")).output;
  assert.match(accountHelp, /--project-to/);
  assert.match(accountHelp, /Additional future months after history/);
  assert.match(accountHelp, /samples\/finance\/savings\.csv/);
  assert.match(accountHelp, /--account-type.*auto\|generic\|investment\|deposit\|debt/);
  assert.equal((await terminal.execute("simulate finance/account -t debt")).values["account-type"], "debt");
  assert.match((await terminal.execute("simulate finance/account --account-type invalid")).output, /must be one of/);
  assert.match((await terminal.execute("simulate finance/account --account-type")).output, /must be one of/);
  assert.match((await terminal.execute("simulate finance/account --project-to 12.5")).output, /whole months/);
  assert.match((await terminal.execute("simulate finance/account --file data.csv")).output, /must be ask/);
  assert.match((await terminal.execute("simulate finance/account --file ../samples/finance/cd.csv")).output, /must be ask/);
  for (const name of ["savings", "401k", "cd", "mortgage", "auto-loan", "credit-card", "401k-career"]) {
    const sample = await terminal.execute(`simulate finance/account --file samples/finance/${name}.csv --project-to 120`);
    assert.equal(sample.app, "simulate");
    assert.equal(sample.values.file, `samples/finance/${name}.csv`);
  }
  assert.deepEqual(await terminal.completeSimulation("simulate finance/account --file a"), {
    value: "simulate finance/account --file ask ", matches: ["ask"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate finance/account --file samples/finance/s"), {
    value: "simulate finance/account --file samples/finance/savings.csv ", matches: ["samples/finance/savings.csv"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate finance/account --account-type inv"), {
    value: "simulate finance/account --account-type investment ", matches: ["investment"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate finance/account -t=deb"), {
    value: "simulate finance/account -t=debt ", matches: ["debt"]
  });
  const profiles = await terminal.execute("simulate finance/profile --file samples/finance/profiles/example.csv --year 2026 --months 24 --set job:10000,disability:2000 --chart take_home_pay,401k --monthly-chart income,health:change --breakdown income:take_home_pay --breakdown-exclude annual_401k_individual_limit");
  assert.equal(profiles.app, "simulate");
  assert.equal(profiles.values.set, "job:10000,disability:2000");
  assert.equal(profiles.values["monthly-chart"], "income,health:change");
  assert.equal(profiles.values.breakdown, "income:take_home_pay");
  assert.equal(profiles.values["breakdown-exclude"], "annual_401k_individual_limit");
  assert.match((await terminal.execute("simulate help finance/profile")).output, /--breakdown-exclude/);
  assert.match((await terminal.execute("simulate finance/profile --breakdown-exclude annual_401k_individual_limit")).output, /requires --breakdown/);
  assert.match((await terminal.execute("simulate help finance/profile")).output, /--chart/);
  assert.match((await terminal.execute("simulate finance/profile --set salary:oops")).output, /must be a number/);
  assert.match((await terminal.execute("simulate finance/profile --months 1.5")).output, /whole number/);
  assert.equal((await terminal.execute("simulate finance/profile")).values.chart, "take_home_pay");
  assert.match((await terminal.execute("simulate finance/profile --chart unaccounted,unaccounted")).output, /unique property names/);
  assert.match((await terminal.execute("simulate finance/profile --monthly-chart health:invalid")).output, /name:change/);
});

test("accepts ask for a supported audio file parameter", async () => {
  const terminal = createTerminal(root, readJSON);
  const help = (await terminal.execute("simulate help audio/profile")).output;
  assert.match(help, /--audio.*ask to choose \.wav or \.mp3/);
  const result = await terminal.execute("simulate audio/profile --audio ask");
  assert.equal(result.app, "simulate");
  assert.equal(result.values.audio, "ask");
  assert.equal((await terminal.execute("simulate audio/profile")).values.audio, "ask");
  for (const command of ["simulate audio/profile --audio", "simulate audio/profile --audio song.mp3"]) {
    assert.match((await terminal.execute(command)).output, /must be ask/);
  }
  assert.deepEqual(await terminal.completeSimulation("simulate audio/pro"), { value: "simulate audio/profile ", matches: ["profile"] });
  const invalidDefinition = createTerminal(root, async (path) => {
    const data = await readJSON(path);
    if (path.endsWith("audio/profile.json")) data.parameters[0].accept = [".ogg"];
    return data;
  });
  assert.match((await invalidDefinition.execute("simulate audio/profile")).output, /invalid simulation parameters/i);
});

test("completes simulation options and fixed values without repeating supplied flags", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.deepEqual(await terminal.completeSimulation("simulate audio/profile "), {
    value: "simulate audio/profile --",
    matches: ["--audio", "--max-duration", "--output", "--size"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate audio/profile --au"), {
    value: "simulate audio/profile --audio ", matches: ["--audio"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate audio/profile --audio "), {
    value: "simulate audio/profile --audio ask ", matches: ["ask"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate audio/profile -a=a"), {
    value: "simulate audio/profile -a=ask ", matches: ["ask"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate physics/projectile --s"), {
    value: "simulate physics/projectile --s", matches: ["--size", "--speed"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate physics/projectile -s "), {
    value: "simulate physics/projectile -s ", matches: []
  });
  assert.deepEqual(await terminal.completeSimulation("simulate physics/projectile -s 30 --sp"), {
    value: "simulate physics/projectile -s 30 --sp", matches: []
  });
  assert.deepEqual(await terminal.completeSimulation("simulate physics/projectile --output=su"), {
    value: "simulate physics/projectile --output=summary ", matches: ["summary"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate physics/projectile --output both --size l"), {
    value: "simulate physics/projectile --output both --size large ", matches: ["large"]
  });
  assert.deepEqual(await terminal.completeSimulation("simulate ./missing --"), {
    value: "simulate ./missing --", matches: []
  });
  assert.deepEqual(await terminal.completeSimulation("simulate help physics/projectile "), {
    value: "simulate help physics/projectile ", matches: []
  });
});

test("describes and applies simulation parameters from the JSON definition", async () => {
  const terminal = createTerminal(root, readJSON);
  const help = await terminal.execute("simulate help physics/projectile");
  assert.match(help.output, /-s, --speed.*default 20/);
  assert.match(help.output, /-a, --angle.*default 45/);
  assert.equal(help.app, undefined);
  const result = await terminal.execute("simulate physics/projectile -s 30 --angle 30 -h 2 --gravity=10");
  assert.deepEqual(result.values, { speed: 30, angle: 30, height: 2, gravity: 10 });
  for (const [command, error] of [
    ["simulate physics/projectile -s", /requires a numeric value/],
    ["simulate physics/projectile -a nope", /requires a numeric value/],
    ["simulate physics/projectile --speed -1", /between 0 and 2000/],
    ["simulate physics/projectile -g 0", /between 0.1 and 100/],
    ["simulate physics/projectile --unknown 1", /Unknown option/],
    ["simulate physics/projectile -s 1 --speed 2", /Duplicate option/]
  ]) {
    assert.match((await terminal.execute(command)).output, error);
  }
});

test("runs projectile motion with shared output options and validates them", async () => {
  const terminal = createTerminal(root, readJSON);
  const help = (await terminal.execute("simulate help physics/projectile")).output;
  assert.match(help, /-h, --height.*default 0/);
  assert.match(help, /--output.*both\|animation\|summary/);
  assert.match(help, /--size.*small\|medium\|large/);
  const result = await terminal.execute("simulate physics/projectile -s 0 -h 80 --gravity=10 --output summary --size=small");
  assert.equal(result.simulation.type, "projectile");
  assert.deepEqual(result.values, { speed: 0, angle: 45, height: 80, gravity: 10 });
  assert.deepEqual(result.options, { output: "summary", size: "small", "max-duration": 15 });
  assert.deepEqual((await terminal.execute("simulate physics/projectile --output animation --size large")).options, { output: "animation", size: "large", "max-duration": 15 });
  assert.deepEqual((await terminal.execute("simulate physics/projectile")).options, { output: "both", size: "medium", "max-duration": 15 });
  assert.deepEqual(await terminal.completeSimulation("simulate physics/free"), { value: "simulate physics/free", matches: [] });
  for (const command of [
    "simulate physics/projectile --output",
    "simulate physics/projectile --output invalid",
    "simulate physics/projectile --size huge",
    "simulate physics/projectile --size small --size large",
    "simulate physics/projectile -h -1",
    "simulate physics/projectile -g 0"
  ]) {
    const invalid = await terminal.execute(command);
    assert.equal(invalid.app, undefined);
    assert.match(invalid.output, /must be|Duplicate option/);
  }
});

test("runs and completes sorting simulations with validated list input", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.deepEqual(await terminal.completeSimulation("simulate computation/bub"), { value: "simulate computation/bubble ", matches: ["bubble"] });
  const help = (await terminal.execute("simulate help computation/bubble")).output;
  assert.match(help, /-v, --values.*1 to 12 comma-separated integers; 0 to 100/);
  for (const algorithm of ["bubble", "insertion", "selection"]) {
    const result = await terminal.execute(`simulate computation/${algorithm} --values=5,2,4,1 --output summary --size small`);
    assert.equal(result.simulation.type, algorithm);
    assert.deepEqual(result.values, { values: [5, 2, 4, 1] });
    assert.deepEqual(result.options, { output: "summary", size: "small", "max-duration": 15 });
    assert.equal((await terminal.execute(`simulate computation/${algorithm}`)).app, "simulate");
  }
  const maximum = await terminal.execute(`simulate computation/bubble -v ${Array(12).fill("100").join(",")}`);
  assert.deepEqual(maximum.values.values, Array(12).fill(100));
  assert.match((await terminal.execute("simulate computation/bubble -v")).output, /requires a comma-separated/);
  for (const input of ["", "1,,2", "1,x", "101", "-1", "1.5", Array(13).fill("1").join(",")]) {
    const result = await terminal.execute(`simulate computation/bubble --values=${input}`);
    assert.equal(result.app, undefined);
    assert.match(result.output, /requires a comma-separated|must contain/);
  }
  assert.match((await terminal.execute("simulate computation/bubble -v 1,2 --values 3")).output, /Duplicate option/);
});

test("applies the shared playback cap and higher physics limits", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.match((await terminal.execute("simulate help physics/projectile")).output, /--max-duration.*1 to 60 seconds.*default 15/);
  const projectile = await terminal.execute("simulate physics/projectile -s 2000 -h 20000 --max-duration=60");
  assert.equal(projectile.app, "simulate");
  assert.equal(projectile.options["max-duration"], 60);
  assert.equal((await terminal.execute("simulate physics/projectile -s 0 -h 20000 --max-duration 1")).app, "simulate");
  assert.equal((await terminal.execute("simulate computation/bubble --max-duration 2.5")).options["max-duration"], 2.5);
  for (const command of [
    "simulate physics/projectile --max-duration",
    "simulate physics/projectile --max-duration 0.9",
    "simulate physics/projectile --max-duration 60.1",
    "simulate computation/bubble --max-duration nope",
    "simulate physics/projectile -h 20000.1",
    "simulate physics/projectile -s 2000.1"
  ]) {
    const result = await terminal.execute(command);
    assert.equal(result.app, undefined);
    assert.match(result.output, /must be between/);
  }
});

test("uses simulation configuration and reports invalid or missing data", async () => {
  const readAlternate = async (path) => path === "etc/simulate.json"
    ? { simulationDirectory: "/usr/share/brandonos/simulations/physics" }
    : readJSON(path);
  const terminal = createTerminal(root, readAlternate);
  assert.equal((await terminal.execute("simulate projectile")).app, "simulate");
  assert.deepEqual(await terminal.completeSimulation("simulate pro"), { value: "simulate projectile ", matches: ["projectile"] });
  const brokenConfig = createTerminal(root, async (path) => path === "etc/simulate.json" ? {} : readJSON(path));
  assert.match((await brokenConfig.execute("simulate projectile")).output, /simulationDirectory/);
  await assert.rejects(brokenConfig.completeSimulation("simulate pro"), /simulationDirectory/);
  const brokenDefinition = createTerminal(root, async (path) => path.endsWith("projectile.json") ? { type: "projectile", defaults: {} } : readJSON(path));
  assert.match((await brokenDefinition.execute("simulate physics/projectile")).output, /invalid simulation definition/i);
});
