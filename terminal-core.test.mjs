import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createTerminal } from "./terminal-core.mjs";

const root = JSON.parse(await readFile(new URL("./file-system/index.json", import.meta.url)));
const readJSON = async (path) => JSON.parse(await readFile(new URL(`./file-system/${path}`, import.meta.url)));

test("navigates and reads indexed JSON content", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.equal((await terminal.execute("pwd")).output, "/root");
  assert.match((await terminal.execute("ls")).output, /notebook\/.*welcome\.txt/);
  await terminal.execute("cd notebook");
  assert.equal(terminal.location(), "~/notebook");
  assert.match((await terminal.execute("cat welcome.txt")).output, /Welcome to the notebook/);
  await terminal.execute("cd ..");
  assert.equal(terminal.location(), "~");
  await terminal.execute("cd /root/notebook");
  await terminal.execute("cd ~");
  assert.equal(terminal.location(), "~");
});

test("distinguishes the filesystem root from root's home", async () => {
  const terminal = createTerminal(root, readJSON);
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
  assert.equal((await terminal.execute("cat ~/welcome.txt")).output.includes("Welcome to Brandon"), true);
  await terminal.execute("cd ~/notebook");
  assert.equal((await terminal.execute("pwd")).output, "/root/notebook");
  await terminal.execute("cd");
  assert.equal((await terminal.execute("pwd")).output, "/root");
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

test("rejects malformed or unsafe index entries", () => {
  assert.throws(() => createTerminal({ type: "directory", entries: { "bad file": { type: "file", source: "file.json" } } }, readJSON), /Invalid entry name/);
  assert.throws(() => createTerminal({ type: "directory", entries: { file: { type: "file", source: "../file.json" } } }, readJSON), /Invalid file/);
  assert.throws(() => createTerminal({ type: "directory", entries: {} }, readJSON), /\/root home directory/);
});

test("completes commands, paths and relative directories", async () => {
  const terminal = createTerminal(root, readJSON);
  assert.deepEqual(terminal.complete("he"), { value: "help ", matches: ["help"] });
  assert.deepEqual(terminal.complete("c"), { value: "c", matches: ["cat", "cd", "clear"] });
  assert.deepEqual(terminal.complete("cd not"), { value: "cd notebook/", matches: ["notebook/"] });
  assert.deepEqual(terminal.complete("cat ~/notebook/w"), { value: "cat ~/notebook/welcome.txt ", matches: ["welcome.txt"] });
  assert.deepEqual(terminal.complete("ls /root/notebook/w"), { value: "ls /root/notebook/welcome.txt ", matches: ["welcome.txt"] });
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
      root: { type: "directory", entries: {
        alpha: { type: "directory", entries: {} },
        alpine: { type: "file", source: "alpine.json" },
        ".hidden": { type: "file", source: "hidden.json" }
      } }
    }
  }, readJSON);
  assert.deepEqual(terminal.complete("ls a"), { value: "ls alp", matches: ["alpha/", "alpine"] });
  assert.deepEqual(terminal.complete("cd a"), { value: "cd alpha/", matches: ["alpha/"] });
  assert.deepEqual(terminal.complete("ls ."), { value: "ls .hidden ", matches: [".hidden"] });
  assert.deepEqual(terminal.complete("ls "), { value: "ls alp", matches: ["alpha/", "alpine"] });
});
