import { Command } from "commander";
import { formatDownFailure, runDown } from "./commands/down.js";
import { formatStatusFailure, runStatus } from "./commands/status.js";
import { formatSummonFailure, runSummon } from "./commands/summon.js";
import { runCommand } from "./lib/run-command.js";

/**
 * Build the CLI program. Exposed as a function so tests can inspect
 * commands without spawning a process.
 */
export const buildProgram = (version: string): Command => {
  const program = new Command();
  program.name("orcs").description("orcs — missions in, receipts out").version(version);

  program
    .command("summon")
    .description("start the local orcs stack")
    .option("--yes", "skip all confirmation prompts", false)
    .option(
      "--file <path>",
      "path to the docker compose file (defaults to docker-compose.orcs.yml)",
    )
    .option("--no-browser", "do not open the web UI in the default browser")
    .option(
      "--demo-mission",
      "after the stack is up, dispatch a small `Hello, orcs` mission against the configured agent runtime (auto-on when OPENROUTER_API_KEY or ANTHROPIC_API_KEY is set)",
    )
    .option("--no-demo-mission", "skip the post-summon demo mission even when an agent key is set")
    .action(
      async (raw: {
        yes?: boolean;
        file?: string;
        browser?: boolean;
        demoMission?: boolean;
      }) => {
        // Commander collapses `--demo-mission` and `--no-demo-mission`
        // onto the same `demoMission` key. When the user passes neither
        // flag the value defaults to `true` (because `--no-demo-mission`
        // implicitly defaults `demoMission` to true) — we cannot
        // distinguish that from an explicit `--demo-mission`, so we
        // treat "no opt-in flag at all" as "use env detection". The
        // flag is forwarded only when the user explicitly asked for it
        // either way.
        const explicit =
          process.argv.includes("--demo-mission") || process.argv.includes("--no-demo-mission")
            ? raw.demoMission === true
              ? "yes"
              : "no"
            : "default";
        await runCommand(
          () =>
            runSummon({
              yes: raw.yes ?? false,
              ...(raw.file ? { file: raw.file } : {}),
              // commander inverts `--no-browser` to `browser: false`.
              noBrowser: raw.browser === false,
              demoMission: explicit,
            }),
          formatSummonFailure,
        );
      },
    );

  program
    .command("down")
    .description("stop the local orcs stack (volumes preserved unless --volumes)")
    .option(
      "--file <path>",
      "path to the docker compose file (defaults to docker-compose.orcs.yml)",
    )
    .option("--volumes", "also remove named volumes — wipes the database", false)
    .action(async (raw: { file?: string; volumes?: boolean }) => {
      await runCommand(
        () =>
          runDown({
            ...(raw.file ? { file: raw.file } : {}),
            volumes: raw.volumes ?? false,
          }),
        formatDownFailure,
      );
    });

  program
    .command("status")
    .description("show the health of every container in the local orcs stack")
    .option(
      "--file <path>",
      "path to the docker compose file (defaults to docker-compose.orcs.yml)",
    )
    .action(async (raw: { file?: string }) => {
      await runCommand(
        () =>
          runStatus({
            ...(raw.file ? { file: raw.file } : {}),
          }),
        formatStatusFailure,
      );
    });

  return program;
};
