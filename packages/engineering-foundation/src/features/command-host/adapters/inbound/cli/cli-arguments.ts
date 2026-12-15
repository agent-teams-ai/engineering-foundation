import { resolve } from "node:path";

import { invalidCommand } from "../../../application/command-reporting.js";

import { defaultCommandConfigPath } from "../../../application/command-invocation.js";

import type {
  CommandInvocation as ParsedArguments,
  OutputFormat,
} from "../../../application/command-invocation.js";

export type { CommandInvocation as ParsedArguments } from "../../../application/command-invocation.js";

const MAX_POSITIONAL_ARGUMENTS: Readonly<Record<string, number>> = Object.freeze({
  "--help": 0,
  "--version": 0,
  "-h": 0,
  "-v": 0,
  "assert-dev-only": 0,
  "assert-registry": 0,
  "agent-workflow": 2,
  "architecture-decisions-promote-baseline": 0,
  baseline: 1,
  attach: 1,
  check: 1,
  ci: 2,
  quality: 1,
  detach: 0,
  explain: 1,
  "gate.run": 1,
  help: 0,
  "public-api-promote-release": 0,
  "public-api-audit": 0,
  "protobuf-qualify-breaking": 0,
  "scaffold-apply": 1,
  "scaffold-plan": 1,
  "scaffold-recover": 0,
  schema: 1,
  "self-check": 0,
  status: 0,
  version: 0,
});

interface ArgumentState {
  readonly positional: string[];
  consumerRoot: string;
  configPath: string;
  configPathProvided: boolean;
  format: OutputFormat;
  readonly providedOptions: Set<string>;
  baseRef?: string;
  bufExecutablePath?: string;
  write: boolean;
  scopeOnly: boolean;
  nativeTransitionPath?: string;
  qualificationOnly?: boolean;
  optionsEnded: boolean;
  consumedValues: number;
  jsonRequested: boolean;
}

const MAXIMUM_CONSUMER_ROOT_BYTES = 512;

function requiredOptionValue(
  args: readonly string[],
  index: number,
  option: string,
  state: ArgumentState,
): string {
  const candidate = args[index + 1];
  if (candidate === undefined || candidate.length === 0 || candidate.startsWith("-")) {
    throw invalidCommand(`${option} requires a value.`);
  }
  state.consumedValues = 1;
  return candidate;
}

function requiredBaseRefValue(
  args: readonly string[],
  index: number,
  state: ArgumentState,
): string {
  const candidate = args[index + 1];
  if (candidate === undefined || candidate.length === 0) {
    throw invalidCommand("--base requires a Git ref.");
  }
  if (candidate.startsWith("-")) {
    throw invalidCommand("The base ref cannot start with a dash.");
  }
  state.consumedValues = 1;
  return candidate;
}

function provideScalarOption(state: ArgumentState, identity: string, displayName: string): void {
  if (state.providedOptions.has(identity)) {
    throw invalidCommand(`${displayName} may be specified only once.`);
  }
  state.providedOptions.add(identity);
}

function consumeQualificationOption(
  args: readonly string[],
  index: number,
  state: ArgumentState,
): boolean {
  const value = args[index];
  if (value === "--write") {
    state.write = true;
    return true;
  }
  if (value === "--scope-only") {
    provideScalarOption(state, "--scope-only", "--scope-only");
    state.scopeOnly = true;
    return true;
  }
  if (value !== "--buf-executable") {
    return false;
  }
  const candidate = requiredOptionValue(args, index, "--buf-executable", state);
  state.bufExecutablePath = candidate;
  return true;
}

function consumePositionalControl(value: string, state: ArgumentState): boolean {
  if (!state.optionsEnded && value === "--") {
    state.optionsEnded = true;
    return true;
  }
  if (state.optionsEnded) {
    state.positional.push(value);
    return true;
  }
  return false;
}

function consumeOutputFormatOption(
  args: readonly string[],
  index: number,
  state: ArgumentState,
): boolean {
  const value = args[index];
  if (value === "--json") {
    state.jsonRequested = true;
    provideScalarOption(state, "output-format", "--json or --format");
    state.format = "json";
    return true;
  }
  if (value !== "--format") {
    return false;
  }
  const candidate = args[index + 1];
  if (candidate !== "json" && candidate !== "text") {
    throw invalidCommand("--format requires json or text.");
  }
  state.consumedValues = 1;
  state.jsonRequested ||= candidate === "json";
  provideScalarOption(state, "output-format", "--json or --format");
  state.format = candidate;
  return true;
}

function consumeArgument(args: readonly string[], index: number, state: ArgumentState): void {
  const value = args[index];
  if (value === undefined) {
    return;
  }
  if (consumePositionalControl(value, state)) {
    return;
  }
  if (consumeOutputFormatOption(args, index, state)) {
    return;
  }
  if (consumeQualificationOption(args, index, state)) {
    return;
  }
  if (value === "--native-transition") {
    provideScalarOption(state, "--native-transition", "--native-transition");
    state.nativeTransitionPath = resolve(
      requiredOptionValue(args, index, "--native-transition", state),
    );
    return;
  }
  if (value === "--qualification-only") {
    provideScalarOption(state, "--qualification-only", "--qualification-only");
    state.qualificationOnly = true;
    return;
  }
  if (value === "--consumer") {
    const candidate = requiredOptionValue(args, index, "--consumer", state);
    provideScalarOption(state, "--consumer", "--consumer");
    const consumerRoot = resolve(candidate);
    if (Buffer.byteLength(consumerRoot, "utf8") > MAXIMUM_CONSUMER_ROOT_BYTES) {
      throw invalidCommand(
        `--consumer resolves beyond ${MAXIMUM_CONSUMER_ROOT_BYTES} UTF-8 bytes.`,
      );
    }
    state.consumerRoot = consumerRoot;
    return;
  }
  if (value === "--base") {
    const candidate = requiredBaseRefValue(args, index, state);
    state.baseRef = candidate;
    return;
  }
  if (value === "--config") {
    const candidate = requiredOptionValue(args, index, "--config", state);
    state.configPath = candidate;
    state.configPathProvided = true;
    return;
  }
  if (value.startsWith("-")) {
    throw invalidCommand(`Unknown option: ${value}.`);
  }
  state.positional.push(value);
  return;
}

function validateCommandOptions(command: string, state: ArgumentState): void {
  validateNonDocumentCommandOptions(command, state);
  if (state.nativeTransitionPath !== undefined && command !== "public-api-promote-release") {
    throw invalidCommand("--native-transition is supported only by public-api-promote-release.");
  }
  if (
    state.qualificationOnly === true &&
    (command !== "public-api-promote-release" || state.nativeTransitionPath === undefined)
  ) {
    throw invalidCommand(
      "--qualification-only requires public-api-promote-release --native-transition.",
    );
  }
  if (command === "baseline" && !state.configPathProvided) {
    throw invalidCommand("baseline requires --config <findings-baseline.yaml>.");
  }
  if (command === "public-api-audit" && (!state.configPathProvided || state.format !== "json")) {
    throw invalidCommand("public-api-audit requires --config and --format json.");
  }
}

function validateNonDocumentCommandOptions(command: string, state: ArgumentState): void {
  if (
    state.scopeOnly &&
    (command !== "quality" || !["check", "format"].includes(state.positional[0] ?? ""))
  ) {
    throw invalidCommand("--scope-only is supported only by quality check or quality format.");
  }
  if (
    state.baseRef !== undefined &&
    (command !== "agent-workflow" ||
      (state.positional[0] !== "changed" && state.positional[0] !== "check-changed"))
  ) {
    throw invalidCommand("--base is supported only by agent-workflow changed or check-changed.");
  }
  if (
    state.configPathProvided &&
    command !== "scaffold-plan" &&
    command !== "public-api-audit" &&
    command !== "baseline"
  ) {
    throw invalidCommand(
      "--config is supported only by scaffold-plan, public-api-audit or baseline.",
    );
  }
  if (state.write && command !== "protobuf-qualify-breaking") {
    throw invalidCommand("--write is supported only by protobuf-qualify-breaking.");
  }
  if (state.bufExecutablePath !== undefined && command !== "protobuf-qualify-breaking") {
    throw invalidCommand("--buf-executable is supported only by protobuf-qualify-breaking.");
  }
}

function validatePositionalArguments(command: string, positional: readonly string[]): void {
  const maximum = MAX_POSITIONAL_ARGUMENTS[command];
  if (maximum !== undefined && positional.length > maximum) {
    throw invalidCommand(
      `${command} accepts at most ${maximum} positional argument${maximum === 1 ? "" : "s"}.`,
    );
  }
}

export type ArgumentAdmission =
  | { readonly kind: "admitted"; readonly invocation: ParsedArguments }
  | { readonly kind: "invalid"; readonly error: unknown; readonly format: OutputFormat };

/** One token traversal owns consumption, rejection precedence and failure output intent. */
export function admitArguments(args: readonly string[]): ArgumentAdmission {
  const state: ArgumentState = {
    positional: [],
    configPath: defaultCommandConfigPath(),
    configPathProvided: false,
    consumerRoot: process.cwd(),
    format: "text",
    providedOptions: new Set<string>(),
    write: false,
    scopeOnly: false,
    optionsEnded: false,
    consumedValues: 0,
    jsonRequested: false,
  };
  let firstFailure: { readonly error: unknown } | undefined;
  const command = commandFromArguments(args);
  const firstArgumentIndex =
    args[0] === "gate" || (args[0] === "repo" && args[1] === "check") ? 2 : 1;
  for (let index = firstArgumentIndex; index < args.length; index += 1) {
    state.consumedValues = 0;
    try {
      consumeArgument(args, index, state);
    } catch (error) {
      firstFailure ??= { error };
    }
    // A valid scalar remains consumed even when a later duplicate/path check
    // rejects it. A flag rejected as a scalar is visited as the next token.
    index += state.consumedValues;
  }
  if (firstFailure === undefined) {
    try {
      validateCommandOptions(command, state);
      validatePositionalArguments(command, state.positional);
      if (!Object.hasOwn(MAX_POSITIONAL_ARGUMENTS, command)) {
        throw invalidCommand(`Unknown command: ${command}.`);
      }
    } catch (error) {
      firstFailure = { error };
    }
  }
  if (firstFailure !== undefined) {
    return {
      kind: "invalid",
      error: firstFailure.error,
      format: state.jsonRequested ? "json" : "text",
    };
  }
  return {
    kind: "admitted",
    invocation: Object.freeze({
      command,
      positional: Object.freeze([...state.positional]),
      consumerRoot: state.consumerRoot,
      configPath: state.configPath,
      format: state.format,
      write: state.write,
      ...(state.scopeOnly ? { scopeOnly: true } : {}),
      ...(state.nativeTransitionPath === undefined
        ? {}
        : { nativeTransitionPath: state.nativeTransitionPath }),
      ...(state.qualificationOnly === true ? { qualificationOnly: true } : {}),
      ...(state.baseRef === undefined ? {} : { baseRef: state.baseRef }),
      ...(state.bufExecutablePath === undefined
        ? {}
        : { bufExecutablePath: state.bufExecutablePath }),
    }),
  };
}

/** Existing internal consumers request a valid invocation or the original failure. */
export function parseArguments(args: readonly string[]): ParsedArguments {
  const admission = admitArguments(args);
  if (admission.kind === "invalid") {
    throw admission.error;
  }
  return admission.invocation;
}

function commandFromArguments(args: readonly string[]): string {
  if (args[0] === "gate") {
    return `${args[0]}.${args[1] ?? ""}`;
  }
  if (args[0] === "repo" && args[1] === "check") {
    return "check";
  }
  return args[0] ?? "help";
}
