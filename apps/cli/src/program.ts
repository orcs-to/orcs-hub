import { Command } from "commander";

/**
 * Build the CLI program. Exposed as a function so tests can inspect
 * commands without spawning a process. The real `summon`, `up`, `open`,
 * `mission`, `orc`, `tool`, `policy`, `receipt` verbs land in later
 * tracks.
 */
export const buildProgram = (version: string): Command => {
  const program = new Command();
  program.name("orcs").description("orcs — missions in, receipts out").version(version);

  program
    .command("summon")
    .description("start the local orcs stack (placeholder)")
    .action(() => {
      console.info("orcs: summon is not yet implemented");
    });

  return program;
};
