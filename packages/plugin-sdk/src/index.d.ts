export type PluginRisk = "low" | "moderate" | "high" | "critical";
export type PluginPermissionScope =
  | "filesystem:read" | "filesystem:write"
  | "network:fetch" | "network:connect"
  | "studio:read" | "studio:write"
  | "desktop:control" | "secrets:use";
export interface PluginPermission {
  id: string;
  description: string;
  scope: PluginPermissionScope;
  risk: PluginRisk;
}
export interface PluginEnvironmentVariable {
  name: string;
  description: string;
  required: boolean;
}
export interface PluginTool {
  name: string;
  description: string;
  risk: PluginRisk;
  permissions: string[];
}
export interface RexevPluginManifest {
  schemaVersion: 1;
  id: string;
  name: string;
  version: string;
  description: string;
  publisher: string;
  license: string;
  runtime: {
    type: "mcp-stdio";
    command: string;
    args: string[];
    env?: PluginEnvironmentVariable[];
  };
  permissions: PluginPermission[];
  tools: PluginTool[];
  homepage?: string;
  repository?: string;
}
export interface ValidationIssue { path: string; message: string; }
export interface ValidationResult { valid: boolean; issues: ValidationIssue[]; }
export function validateManifest(value: unknown): ValidationResult;
export function readManifest(directory?: string): Promise<{ manifest: RexevPluginManifest; result: ValidationResult }>;
export function createMcpDescriptor(manifest: RexevPluginManifest): {
  name: string; transport: "stdio"; command: string; args: string[];
  newTools: "review"; toolRisk: Record<string, PluginRisk>;
};
