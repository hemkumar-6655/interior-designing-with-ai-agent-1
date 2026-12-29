import {
  ASSET_CATALOG,
  CEILING_FINISHES,
  FLOOR_MATERIALS,
  LIGHTING_PRESETS,
  WALL_PALETTE,
  getAssetById,
} from '../src/lib/catalog.ts';
import { ROOM_TEMPLATES } from '../src/lib/templates.ts';
import type { VerifiedAuthUser } from './auth.ts';

export const MCP_PROTOCOL_VERSION = '2025-03-26';
export const MCP_SERVER_INFO = {
  name: 'gruhabuddy-studio-mcp',
  version: '1.0.0',
  description:
    'GruhaBuddy Interior Design Studio Model Context Protocol server exposing catalog search, materials, room templates, budget estimation, navigation guidance, and active room context.',
} as const;

export const ALLOWED_NAV_SECTIONS = [
  'landing',
  'dashboard',
  'studio',
  'photo',
  'moodboard',
  'templates',
  'library',
  'projects',
  'plan',
  'scan',
  'profile',
  'preferences',
  'login',
  'register',
  'admin',
] as const;

export type NavSectionId = (typeof ALLOWED_NAV_SECTIONS)[number];

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments: Array<{
    name: string;
    description: string;
    required?: boolean;
  }>;
}

export interface McpExecutionContext {
  authUser?: VerifiedAuthUser | null;
  activeRoomSummary?: {
    name?: string;
    roomType?: string;
    width?: number;
    length?: number;
    height?: number;
    itemCount?: number;
    floorMaterial?: string;
    wallFinish?: string;
    lightingPreset?: string;
    estimatedTotalUsd?: number;
  } | null;
  currentSection?: string;
}

export interface McpToolCallOutput {
  content: Array<{ type: 'text'; text: string }>;
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
  suggestedAction?: { label: string; section: NavSectionId };
  summary: string;
}

const SECTION_DESCRIPTIONS: Record<NavSectionId, { label: string; summary: string; requiresAuth?: boolean; requiresAdmin?: boolean }> = {
  landing: { label: 'Home', summary: 'Interactive 3D residence showcase and studio overview.' },
  dashboard: { label: 'Workspace', summary: 'Launch templates, saved projects, and room creation tools.' },
  studio: { label: '3D Studio', summary: 'Full interactive 3D interior editor with furniture, materials, lighting, and AI redesign.' },
  photo: { label: 'Photo to 3D', summary: 'Upload room photographs to analyze layout and reconstruct an editable 3D room.' },
  moodboard: { label: 'Moodboard', summary: 'Generate coordinated material, color, and furniture moodboards with Gemini.' },
  templates: { label: 'Templates', summary: 'Browse pre-built rooms including living, bedroom, kitchen, dining, office, bathroom, and two-storey residence.' },
  library: { label: 'Asset Library', summary: 'Search furniture, lighting, plants, decor, doors, windows, flooring, and wall finishes.' },
  projects: { label: 'Projects', summary: 'Manage saved design projects, duplicates, revisions, and JSON exports.' },
  plan: { label: 'Plot Planner', summary: 'Sketch plot layouts and convert planned rooms directly into 3D living spaces.' },
  scan: { label: 'Scan Room', summary: 'Enter real room measurements to generate a dimension-accurate editable 3D space.' },
  profile: { label: 'My Account & Requests', summary: 'Manage your profile, email verification, and private interior design requests.', requiresAuth: true },
  preferences: { label: 'Preferences', summary: 'Toggle dark/light theme, units (metric/imperial), grid snapping, and backups.' },
  login: { label: 'Sign In', summary: 'Sign in with Email/Password or Google Sign-In.' },
  register: { label: 'Create Account', summary: 'Register a free customer account with email verification.' },
  admin: { label: 'Admin Console', summary: 'Protected studio administration console for customers, requests, projects, and audit logs.', requiresAdmin: true },
};

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'search_catalog',
    description:
      'Search GruhaBuddy furniture, lighting, decor, appliances, flooring, wall finishes, and material samples by keyword, category, or max price in USD.',
    inputSchema: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Keyword to match against item name, tags, description, or material (e.g., "walnut", "sofa", "travertine", "lamp").',
        },
        category: {
          type: 'string',
          description: 'Optional category filter: sofas, chairs, tables, beds, wardrobes, cabinets, appliances, lighting, decor, openings, flooring, walls.',
        },
        maxPriceUsd: {
          type: 'number',
          description: 'Optional maximum price in USD.',
        },
        limit: {
          type: 'number',
          description: 'Maximum results to return (1 to 15, default 8).',
        },
      },
    },
  },
  {
    name: 'list_materials_and_lighting',
    description:
      'List GruhaBuddy flooring materials, limewash wall finishes, ceiling finishes, and lighting presets with swatch hex codes.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['all', 'floors', 'walls', 'ceilings', 'lighting'],
          description: 'Subset of finish/lighting options to return.',
        },
      },
    },
  },
  {
    name: 'list_room_templates',
    description:
      'List pre-built GruhaBuddy 3D room templates with room type, dimensions, area in square meters, and furniture count.',
    inputSchema: {
      type: 'object',
      properties: {
        roomType: {
          type: 'string',
          description: 'Optional filter (living, bedroom, kitchen, dining, bathroom, office, study, studio).',
        },
      },
    },
  },
  {
    name: 'estimate_room_budget',
    description:
      'Calculate an itemized USD budget estimate from GruhaBuddy catalog asset IDs and quantities, with optional 15% installation & styling allowance.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          description: 'List of catalog asset IDs and quantities.',
          items: {
            type: 'object',
            properties: {
              assetId: { type: 'string', description: 'Exact GruhaBuddy asset ID (e.g., asset_sofa_l).' },
              quantity: { type: 'number', description: 'Item count (1 to 50).' },
            },
            required: ['assetId'],
          },
        },
        includeInstallation: {
          type: 'boolean',
          description: 'If true, adds a 15% delivery, installation, and styling contingency.',
        },
      },
      required: ['items'],
    },
  },
  {
    name: 'get_current_room_summary',
    description:
      'Inspect the user’s currently active 3D room context and active section inside GruhaBuddy.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'get_studio_navigation_guide',
    description:
      'Get a concise guide to GruhaBuddy pages, features, authentication workflow, and role permissions (CUSTOMER vs ADMIN).',
    inputSchema: {
      type: 'object',
      properties: {
        topic: {
          type: 'string',
          enum: ['all', 'design_tools', 'auth_rbac', 'design_requests'],
          description: 'Optional topic focus.',
        },
      },
    },
  },
  {
    name: 'navigate_to_section',
    description:
      'Suggest a one-click navigation action inside GruhaBuddy so the user can jump straight to a tool or page.',
    inputSchema: {
      type: 'object',
      properties: {
        section: {
          type: 'string',
          enum: [...ALLOWED_NAV_SECTIONS],
          description: 'Target GruhaBuddy section ID.',
        },
        label: {
          type: 'string',
          description: 'Optional short button label (max 40 chars).',
        },
      },
      required: ['section'],
    },
  },
  {
    name: 'auth_session_info',
    description:
      'Return the caller’s own verified authentication status and role if a Firebase ID token was supplied. Never exposes other users’ records.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

export const MCP_RESOURCES: McpResourceDefinition[] = [
  {
    uri: 'gruhabuddy://catalog',
    name: 'GruhaBuddy Asset Catalog',
    description: 'Complete list of 3D furniture, lighting, decor, appliances, and material samples.',
    mimeType: 'application/json',
  },
  {
    uri: 'gruhabuddy://materials',
    name: 'Materials & Finishes Palette',
    description: 'Flooring materials, wall limewash palette, and ceiling finishes.',
    mimeType: 'application/json',
  },
  {
    uri: 'gruhabuddy://templates',
    name: 'Room Templates',
    description: 'Architectural 3D starter room templates and metadata.',
    mimeType: 'application/json',
  },
  {
    uri: 'gruhabuddy://lighting',
    name: 'Lighting Presets',
    description: 'Sun angles, warmth, exposure, and fixture intensity presets.',
    mimeType: 'application/json',
  },
  {
    uri: 'gruhabuddy://help',
    name: 'Studio Guide & RBAC Overview',
    description: 'Navigation map, customer design requests workflow, and role permissions.',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS: McpPromptDefinition[] = [
  {
    name: 'design_room_brief',
    description: 'Draft a structured interior design request ready to submit from My Profile.',
    arguments: [
      { name: 'roomType', description: 'Room type (e.g., living, bedroom, kitchen)', required: true },
      { name: 'style', description: 'Preferred style (e.g., Japandi, Modern Luxury)', required: true },
      { name: 'budgetUsd', description: 'Target budget in USD', required: false },
    ],
  },
  {
    name: 'material_pairing',
    description: 'Recommend a coordinated floor, wall, ceiling, and lighting pairing from GruhaBuddy.',
    arguments: [
      { name: 'mood', description: 'Desired mood (e.g., warm serene, moody gallery, bright coastal)', required: true },
    ],
  },
  {
    name: 'budget_estimator',
    description: 'Create a furnished room shopping list and calculate a GruhaBuddy USD estimate.',
    arguments: [
      { name: 'roomType', description: 'Target room type', required: true },
      { name: 'budgetUsd', description: 'Maximum budget in USD', required: true },
    ],
  },
];

function asObject(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

function clampString(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function wrapSuccess(structured: Record<string, unknown>, summary: string, suggestedAction?: { label: string; section: NavSectionId }): McpToolCallOutput {
  return {
    content: [{ type: 'text', text: JSON.stringify(structured, null, 2) }],
    structuredContent: structured,
    summary,
    ...(suggestedAction ? { suggestedAction } : {}),
  };
}

function wrapError(message: string): McpToolCallOutput {
  return {
    content: [{ type: 'text', text: JSON.stringify({ error: message }) }],
    isError: true,
    summary: message,
  };
}

export function executeMcpTool(
  name: string,
  rawArgs: unknown,
  ctx: McpExecutionContext = {}
): McpToolCallOutput {
  const args = asObject(rawArgs);

  switch (name) {
    case 'search_catalog': {
      const q = clampString(args.query, 80).toLowerCase();
      const category = clampString(args.category, 40).toLowerCase();
      const maxPrice =
        typeof args.maxPriceUsd === 'number' && Number.isFinite(args.maxPriceUsd) && args.maxPriceUsd >= 0
          ? args.maxPriceUsd
          : undefined;
      const rawLimit = typeof args.limit === 'number' && Number.isFinite(args.limit) ? Math.round(args.limit) : 8;
      const maxItems = Math.max(1, Math.min(15, rawLimit));

      const matches = ASSET_CATALOG.filter((item) => {
        if (category && item.category.toLowerCase() !== category) return false;
        if (maxPrice !== undefined && item.priceUsd > maxPrice) return false;
        if (!q) return true;
        const haystack = [
          item.id,
          item.name,
          item.category,
          item.description,
          ...(item.tags ?? []),
          ...(item.libraryGroups ?? []),
          ...item.variants.map((v) => v.label),
        ]
          .join(' ')
          .toLowerCase();
        return q.split(/\s+/).every((tok) => haystack.includes(tok));
      }).slice(0, maxItems);

      const items = matches.map((m) => ({
        id: m.id,
        name: m.name,
        category: m.category,
        priceUsd: m.priceUsd,
        dimensionsM: m.dimensions,
        description: m.description,
        variants: m.variants.map((v) => ({ id: v.id, label: v.label, color: v.color })),
        placeableIn3D: Boolean(m.modelId),
      }));

      return wrapSuccess(
        { count: items.length, totalCatalogSize: ASSET_CATALOG.length, items },
        `Found ${items.length} catalog item${items.length === 1 ? '' : 's'}${q ? ` for "${q}"` : ''}.`
      );
    }

    case 'list_materials_and_lighting': {
      const kind = clampString(args.kind, 20) || 'all';
      const result: Record<string, unknown> = {};
      if (kind === 'all' || kind === 'floors') result.floors = FLOOR_MATERIALS;
      if (kind === 'all' || kind === 'walls') result.walls = WALL_PALETTE;
      if (kind === 'all' || kind === 'ceilings') result.ceilings = CEILING_FINISHES;
      if (kind === 'all' || kind === 'lighting') {
        result.lightingPresets = LIGHTING_PRESETS.map((l) => ({
          id: l.id,
          name: l.name,
          description: l.description,
          warmth: l.warmth,
          brightness: l.brightness,
          artificialColorTemp: l.artificialColorTemp,
        }));
      }
      return wrapSuccess(result, `Loaded ${kind} finishes & lighting options.`);
    }

    case 'list_room_templates': {
      const rt = clampString(args.roomType, 30).toLowerCase();
      const templates = ROOM_TEMPLATES.filter((t) => !rt || t.roomType.toLowerCase() === rt).map((t) => ({
        id: t.id,
        name: t.name,
        roomType: t.roomType,
        subtitle: t.subtitle,
        areaSqm: t.areaSqm,
        dimensionsM: t.scene.dimensions,
        floorMaterial: t.scene.surfaces.floorMaterial,
        wallFinish: t.scene.surfaces.wallFinish,
        lightingPreset: t.scene.lighting.preset,
        itemCount: t.scene.items.length,
        estimatedTotalUsd: t.scene.items.reduce((sum, it) => sum + (it.customPriceUsd ?? it.priceUsd), 0),
      }));
      return wrapSuccess(
        { count: templates.length, templates },
        `Listed ${templates.length} room template${templates.length === 1 ? '' : 's'}.`
      );
    }

    case 'estimate_room_budget': {
      const rawItems = Array.isArray(args.items) ? args.items.slice(0, 30) : [];
      if (rawItems.length === 0) {
        return wrapError('Provide at least one item ({ assetId, quantity }) to estimate budget.');
      }
      const lineItems: Array<{ assetId: string; name: string; unitPriceUsd: number; quantity: number; lineTotalUsd: number }> = [];
      const missingIds: string[] = [];
      let subtotalUsd = 0;

      for (const entry of rawItems) {
        const obj = asObject(entry);
        const assetId = clampString(obj.assetId, 80);
        const quantity = Math.max(1, Math.min(50, Math.round(Number(obj.quantity) || 1)));
        const asset = getAssetById(assetId);
        if (!asset) {
          if (assetId) missingIds.push(assetId);
          continue;
        }
        const lineTotalUsd = asset.priceUsd * quantity;
        subtotalUsd += lineTotalUsd;
        lineItems.push({
          assetId: asset.id,
          name: asset.name,
          unitPriceUsd: asset.priceUsd,
          quantity,
          lineTotalUsd,
        });
      }

      const includeInstallation = Boolean(args.includeInstallation);
      const installationUsd = includeInstallation ? Math.round(subtotalUsd * 0.15) : 0;
      const totalUsd = subtotalUsd + installationUsd;

      return wrapSuccess(
        {
          lineItems,
          missingIds,
          subtotalUsd,
          includeInstallation,
          installationUsd,
          totalUsd,
          currency: 'USD',
        },
        `Estimated total: $${totalUsd.toLocaleString()} across ${lineItems.length} item${lineItems.length === 1 ? '' : 's'}.`
      );
    }

    case 'get_current_room_summary': {
      if (!ctx.activeRoomSummary) {
        return wrapSuccess(
          {
            currentSection: ctx.currentSection ?? 'landing',
            activeRoom: null,
            note: 'No room details were supplied from the browser. Open a room in Studio to inspect its dimensions and items.',
          },
          `Viewing ${ctx.currentSection ?? 'landing'} page.`
        );
      }
      return wrapSuccess(
        {
          currentSection: ctx.currentSection ?? 'studio',
          activeRoom: ctx.activeRoomSummary,
        },
        `Inspected "${ctx.activeRoomSummary.name ?? 'Active Room'}" (${ctx.activeRoomSummary.itemCount ?? 0} items).`
      );
    }

    case 'get_studio_navigation_guide': {
      const topic = clampString(args.topic, 30) || 'all';
      const payload: Record<string, unknown> = { topic };
      if (topic === 'all' || topic === 'design_tools') {
        payload.sections = SECTION_DESCRIPTIONS;
      }
      if (topic === 'all' || topic === 'auth_rbac') {
        payload.roles = {
          CUSTOMER: 'Can register, verify email, edit own profile, manage own design requests, and sync own 3D projects.',
          ADMIN: 'Verified via server ADMIN_EMAILS or Firebase Auth custom claim. Accesses #/admin to manage customers, design requests, projects, and immutable activity logs.',
        };
      }
      if (topic === 'all' || topic === 'design_requests') {
        payload.designRequestWorkflow = [
          'Sign in or register as a CUSTOMER at #/register.',
          'Verify your email address using the link sent to your inbox.',
          'Open My Account & Requests (#/profile) and click "New Request".',
          'Track studio status updates (pending → in_review → approved → in_progress → completed) and admin notes.',
        ];
      }
      return wrapSuccess(payload, `Retrieved GruhaBuddy guide (${topic}).`);
    }

    case 'navigate_to_section': {
      const sectionRaw = clampString(args.section, 32) as NavSectionId;
      if (!ALLOWED_NAV_SECTIONS.includes(sectionRaw)) {
        return wrapError(`Unknown section "${sectionRaw}". Allowed: ${ALLOWED_NAV_SECTIONS.join(', ')}.`);
      }
      if (sectionRaw === 'admin' && !ctx.authUser?.isAdmin) {
        return wrapError('Admin Console (#/admin) is restricted to verified administrators.');
      }
      const info = SECTION_DESCRIPTIONS[sectionRaw];
      const customLabel = clampString(args.label, 40) || `Open ${info.label}`;
      return wrapSuccess(
        { section: sectionRaw, label: customLabel, summary: info.summary },
        `Ready to open ${info.label}.`,
        { label: customLabel, section: sectionRaw }
      );
    }

    case 'auth_session_info': {
      if (!ctx.authUser) {
        return wrapSuccess(
          { authenticated: false, role: 'VISITOR' },
          'Caller is browsing as an unauthenticated visitor.'
        );
      }
      return wrapSuccess(
        {
          authenticated: true,
          uid: ctx.authUser.uid,
          email: ctx.authUser.email,
          emailVerified: ctx.authUser.emailVerified,
          role: ctx.authUser.role,
          authSource: ctx.authUser.authSource,
        },
        `Signed in as ${ctx.authUser.role}.`
      );
    }

    default:
      return wrapError(`Unknown MCP tool: "${name}".`);
  }
}

export function readMcpResource(uri: string): { contents: Array<{ uri: string; mimeType: string; text: string }> } | null {
  switch (uri) {
    case 'gruhabuddy://catalog':
      return {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(
              ASSET_CATALOG.map((a) => ({
                id: a.id,
                name: a.name,
                category: a.category,
                priceUsd: a.priceUsd,
                dimensions: a.dimensions,
                tags: a.tags,
              })),
              null,
              2
            ),
          },
        ],
      };
    case 'gruhabuddy://materials':
      return {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify({ floors: FLOOR_MATERIALS, walls: WALL_PALETTE, ceilings: CEILING_FINISHES }, null, 2),
          },
        ],
      };
    case 'gruhabuddy://templates':
      return {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(
              ROOM_TEMPLATES.map((t) => ({
                id: t.id,
                name: t.name,
                roomType: t.roomType,
                areaSqm: t.areaSqm,
                subtitle: t.subtitle,
                itemCount: t.scene.items.length,
              })),
              null,
              2
            ),
          },
        ],
      };
    case 'gruhabuddy://lighting':
      return {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(LIGHTING_PRESETS, null, 2),
          },
        ],
      };
    case 'gruhabuddy://help':
      return {
        contents: [
          {
            uri,
            mimeType: 'application/json',
            text: JSON.stringify(SECTION_DESCRIPTIONS, null, 2),
          },
        ],
      };
    default:
      return null;
  }
}

export function getMcpPromptMessages(
  name: string,
  rawArgs: unknown
): { description: string; messages: Array<{ role: 'user'; content: { type: 'text'; text: string } }> } | null {
  const args = asObject(rawArgs);
  switch (name) {
    case 'design_room_brief': {
      const roomType = clampString(args.roomType, 40) || 'living room';
      const style = clampString(args.style, 60) || 'Modern Luxury';
      const budget = clampString(args.budgetUsd, 20) || '18000';
      return {
        description: 'Draft a structured customer design request brief.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Help me draft a GruhaBuddy design request for a ${roomType} in the ${style} style with a target budget of $${budget}. Recommend matching catalog items and materials.`,
            },
          },
        ],
      };
    }
    case 'material_pairing': {
      const mood = clampString(args.mood, 80) || 'warm architectural calm';
      return {
        description: 'Recommend a cohesive floor, wall, ceiling, and lighting combination.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Use list_materials_and_lighting to recommend a coordinated floor, wall, ceiling, and lighting preset pairing for a "${mood}" atmosphere.`,
            },
          },
        ],
      };
    }
    case 'budget_estimator': {
      const roomType = clampString(args.roomType, 40) || 'living';
      const budget = clampString(args.budgetUsd, 20) || '15000';
      return {
        description: 'Assemble a room furnishing list and compute budget.',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Search the GruhaBuddy catalog for a ${roomType}, select a balanced set of items under $${budget}, and run estimate_room_budget including installation.`,
            },
          },
        ],
      };
    }
    default:
      return null;
  }
}

export function toGeminiFunctionTools() {
  return MCP_TOOLS.map((tool) => ({
    type: 'function' as const,
    name: tool.name,
    description: tool.description,
    parameters: tool.inputSchema,
  }));
}

export function getMcpManifest() {
  return {
    protocolVersion: MCP_PROTOCOL_VERSION,
    serverInfo: MCP_SERVER_INFO,
    capabilities: {
      tools: { listChanged: false },
      resources: { listChanged: false },
      prompts: { listChanged: false },
    },
    endpoint: '/api/mcp',
    transport: 'streamable-http-jsonrpc',
    toolCount: MCP_TOOLS.length,
    resourceCount: MCP_RESOURCES.length,
    promptCount: MCP_PROMPTS.length,
    tools: MCP_TOOLS,
    resources: MCP_RESOURCES,
    prompts: MCP_PROMPTS,
  };
}

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export function handleMcpJsonRpc(
  body: unknown,
  ctx: McpExecutionContext = {}
): { status: number; response: Record<string, unknown> | null } {
  const req = asObject(body) as JsonRpcRequest;
  const hasId = req.id !== undefined && req.id !== null;
  const id = hasId ? req.id : null;

  if (req.jsonrpc !== '2.0' || typeof req.method !== 'string' || !req.method.trim()) {
    return {
      status: 400,
      response: {
        jsonrpc: '2.0',
        id,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
      },
    };
  }

  const params = asObject(req.params);

  switch (req.method) {
    case 'initialize':
      return {
        status: 200,
        response: {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: MCP_PROTOCOL_VERSION,
            capabilities: {
              tools: { listChanged: false },
              resources: { listChanged: false },
              prompts: { listChanged: false },
            },
            serverInfo: MCP_SERVER_INFO,
          },
        },
      };

    case 'notifications/initialized':
      return { status: 202, response: null };

    case 'ping':
      return { status: 200, response: { jsonrpc: '2.0', id, result: {} } };

    case 'tools/list':
      return {
        status: 200,
        response: { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } },
      };

    case 'tools/call': {
      const toolName = clampString(params.name, 80);
      if (!toolName) {
        return {
          status: 400,
          response: {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'Missing required parameter "name" for tools/call.' },
          },
        };
      }
      const toolResult = executeMcpTool(toolName, params.arguments, ctx);
      return {
        status: 200,
        response: {
          jsonrpc: '2.0',
          id,
          result: {
            content: toolResult.content,
            ...(toolResult.structuredContent ? { structuredContent: toolResult.structuredContent } : {}),
            ...(toolResult.isError ? { isError: true } : {}),
          },
        },
      };
    }

    case 'resources/list':
      return {
        status: 200,
        response: { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } },
      };

    case 'resources/read': {
      const uri = clampString(params.uri, 200);
      const resource = readMcpResource(uri);
      if (!resource) {
        return {
          status: 200,
          response: {
            jsonrpc: '2.0',
            id,
            error: { code: -32002, message: `Resource not found: ${uri}` },
          },
        };
      }
      return { status: 200, response: { jsonrpc: '2.0', id, result: resource } };
    }

    case 'prompts/list':
      return {
        status: 200,
        response: { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } },
      };

    case 'prompts/get': {
      const promptName = clampString(params.name, 80);
      const prompt = getMcpPromptMessages(promptName, params.arguments);
      if (!prompt) {
        return {
          status: 200,
          response: {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: `Prompt not found: ${promptName}` },
          },
        };
      }
      return { status: 200, response: { jsonrpc: '2.0', id, result: prompt } };
    }

    default:
      return {
        status: 200,
        response: {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${req.method}` },
        },
      };
  }
}
