import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { NusaError, toNusaError } from '../core/errors.js';
import type { Logger } from '../core/logger.js';
import { newRequestId } from '../core/logger.js';
import { errorResult } from './envelope.js';

export interface ToolSpec<I extends z.ZodObject, O extends z.ZodObject> {
  /** snake_case, `nusa_` prefix. */
  name: string;
  title: string;
  /** English with key Indonesian terms. No upstream text, no instructions beyond when/how to use. */
  description: string;
  input: I;
  output: O;
  handler: (
    args: z.infer<I>,
    ctx: { requestId: string; log: Logger },
  ) => Promise<{
    structured: z.infer<O>;
    /** Concise human-readable text for clients that ignore structuredContent. */
    text: string;
  }>;
}

export interface ToolDef {
  name: string;
  outputSchema: z.ZodObject;
  /** Same code path as the MCP handler; used by tests and tooling. */
  exec(
    args: unknown,
    log: Logger,
  ): Promise<{
    content: Array<{ type: 'text'; text: string }>;
    structuredContent?: Record<string, unknown>;
    isError?: true;
  }>;
  register(server: McpServer, log: Logger): void;
}

/**
 * Every tool is read-only, idempotent and open-world by construction. There is
 * no way to register a tool without these annotations through this helper.
 */
export function defineTool<I extends z.ZodObject, O extends z.ZodObject>(
  spec: ToolSpec<I, O>,
): ToolDef {
  if (!/^nusa_[a-z0-9_]+$/.test(spec.name)) {
    throw new Error(`Tool name must be snake_case with nusa_ prefix: ${spec.name}`);
  }
  const exec = async (args: unknown, log: Logger) => {
    const requestId = newRequestId();
    const reqLog = log.child({ tool: spec.name, requestId });
    const started = Date.now();
    try {
      const parsed = spec.input.safeParse(args);
      if (!parsed.success) {
        throw new NusaError(
          'invalid_input',
          'Invalid arguments: ' +
            parsed.error.issues.map((i) => i.path.join('.') + ' ' + i.message).join('; '),
        );
      }
      const out = await spec.handler(parsed.data as z.infer<I>, { requestId, log: reqLog });
      reqLog.info('tool ok', { ms: Date.now() - started });
      return {
        content: [{ type: 'text' as const, text: out.text }],
        structuredContent: out.structured as Record<string, unknown>,
      };
    } catch (err) {
      const e = err instanceof NusaError ? err : toNusaError(err);
      reqLog.warn('tool error', { code: e.code, ms: Date.now() - started });
      return errorResult(e);
    }
  };
  return {
    name: spec.name,
    outputSchema: spec.output,
    exec,
    register(server, log) {
      server.registerTool(
        spec.name,
        {
          title: spec.title,
          description: spec.description,
          inputSchema: spec.input,
          outputSchema: spec.output,
          annotations: {
            title: spec.title,
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: true,
          },
        },
        ((args: unknown) => exec(args, log)) as never,
      );
    },
  };
}
