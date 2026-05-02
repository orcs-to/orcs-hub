#!/usr/bin/env node
import { buildProgram } from "./program.js";

const program = buildProgram("0.0.0");
program.parseAsync(process.argv);
