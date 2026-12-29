import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { ASSET_CATALOG, FLOOR_MATERIALS, LIGHTING_PRESETS, WALL_PALETTE } from './src/lib/catalog.ts';
import {
  DEFAULT_GEMINI_MODEL,
  classifyGeminiError,
  createRateLimiter,
  getGeminiContext,
  getGeminiStatusSnapshot,
  getMissingKeyMessage,
  recordGeminiFailure,
  recordGeminiSuccess,
  scrubSecrets,
  verifyGeminiConnectivity,
} from './server/gemini.ts';
import {
  getFirebaseServerSummary,
  requireAdmin,
  requireFirebaseAuth,
  verifyFirebaseBearerToken,
  type AuthenticatedRequest,
  type VerifiedAuthUser,
} from './server/auth.ts';
import {
  executeMcpTool,
  getMcpManifest,
  handleMcpJsonRpc,
  toGeminiFunctionTools,
  type McpExecutionContext,
  type NavSectionId,
} from './server/mcp.ts';
import { validateDesignCommand } from './src/lib/sceneLogic.ts';
import {
  cancelJobForOwner,
  createAnalyzeJob,
  createGenerateJob,
  executeFastPhotoAnalysis,
  executeFastPhotoSceneGen,
  getJobSnapshotForOwner,
  retryJobForOwner,
} from './server/photoJobs.ts';
import { sanitizeMoodboard } from './src/lib/moodboard.ts';
import type {
  DesignCommand,
  PhotoDesignRequirements,
  PhotoMimeType,
  PhotoRoomAnalysis,
  RoomCategory,
  SceneDocument,
} from './src/types/scene.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const VALID_ASSETS_SUMMARY = ASSET_CATALOG.filter((a) => Boolean(a.modelId))
  .map(
    (a) =>
      `- ${a.id} (${a.category}): "${a.name}", $${a.priceUsd}, dims ${a.dimensions.width}x${a.dimensions.depth}x${a.dimensions.height}m, variants: ${a.variants.map((v) => `${v.id}=${v.color}`).join(', ')}`
  )
  .join('\n');

const VALID_FLOORS = FLOOR_MATERIALS.map((f) => `${f.id} (${f.name})`).join(', ');
const VALID_WALLS = WALL_PALETTE.map((w) => `${w.id}=${w.color} (${w.name})`).join(', ');
const VALID_LIGHTS = LIGHTING_PRESETS.map((l) => `${l.id} (${l.name})`).join(', ');

const DESIGN_SYSTEM_INSTRUCTION = `You are the senior architectural interior designer inside GRUHABUDDY.
You receive a user's design request plus the current 3D room JSON summary.
Respond ONLY with JSON matching the provided schema.
Return a concise, warm, architectural rationale in "message" and an ordered array of concrete scene-editing commands in "commands".
Always produce valid commands that actually edit the room rather than only giving advice.

Available floor materials: ${VALID_FLOORS}
Available wall finishes: ${VALID_WALLS}
Available lighting presets: ${VALID_LIGHTS}
Available ceiling finishes: matte_white, warm_plaster, oak_slats, dark_charcoal
Available 3D assets (use exact assetId strings):
${VALID_ASSETS_SUMMARY}

Rules:
- Room coordinates are centered at (0,0). X ranges roughly [-width/2 + 0.5, width/2 - 0.5], Z ranges roughly [-length/2 + 0.5, length/2 - 0.5].
- North wall is -Z, South wall is +Z, West wall (windows) is -X, East wall (door) is +X.
- For "luxury" or "Modern Luxury", favor honed_travertine or smoked_walnut flooring, warm_stone or limewash_ivory walls, golden_hour lighting, chandelier_linear or pendant_alabaster, plant_olive_tree, wall_art_linen, and sculpture_ceramic_vase.
- For "Minimalist", favor microcement or european_oak flooring, limewash_ivory walls, studio_neutral lighting, uncluttered spacing, and neutral linen/stone finishes.
- For "Contemporary", favor herringbone_oak flooring, soft_greige walls, sculptural chairs, linear lighting, and balanced charcoal/bronze contrast.
- For "Scandinavian", favor pale european_oak flooring, limewash_ivory walls, morning_daylight brightness, bouclé armchairs, fiddle_leaf_fig, and warm oak accents.
- For "Industrial", favor microcement flooring, charcoal_plaster accent wall, dark leather seating, studio_neutral lighting, and blackened metal accents.
- For "Japandi", favor european_oak flooring, warm_stone or muted_sand walls, low-profile furniture, ceramic vases, fiddle_leaf_fig or olive tree, and golden_hour warmth.
- For "Modern Classic", favor herringbone_oak flooring, warm_stone walls, fluted_wall_panel, arch_column_plinth, chandelier_linear, and tailored drapery (curtain_linen_pair).
- For "Traditional Indian", favor honed_travertine or smoked_walnut flooring, clay_taupe or muted_sand walls, warm golden_hour lighting, rich walnut joinery, woven rugs, and brass sconces/chandeliers.
- Never move, replace, recolor, or remove any item marked locked: true.
- You can target an individual wall with set_wall_color by passing wallSide ("north"|"south"|"east"|"west"), surfaceType ("plaster"|"wallpaper"|"marble"|"stone"|"wood"|"tiles"|"concrete"), and roughness (0.1-1.0).
- You can change a piece's surface finish with recolor_item by passing materialType ("fabric"|"linen"|"velvet"|"suede"|"leather"|"wood"|"brushed_metal"|"metal"|"glass"|"marble"|"granite"|"stone"|"concrete"|"ceramic"|"tiles"|"painted").
- For "brighter", use morning_daylight or studio_neutral, higher brightness (1.2-1.45), higher exposure (1.12-1.3), and lighter wall colors.
- For replacing a sofa, use replace_item with targetCategory="sofas" and newAssetId="asset_sofa_l" (for L-shaped) or "asset_sofa_3".
- For budgeting requests, consider prices listed above, remove/replace costly items only if requested, and write a brief estimate summary in "budgetNote".
- Keep "message" concise (1-3 sentences explaining the design rationale).`;

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    message: { type: 'string', description: 'Concise explanation of the changes applied to the room.' },
    budgetNote: { type: 'string', description: 'Optional brief budget summary if relevant.' },
    commands: {
      type: 'array',
      description: 'Ordered list of structured 3D scene modification commands.',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: [
              'set_wall_color',
              'set_floor_material',
              'set_ceiling_finish',
              'set_lighting',
              'add_item',
              'replace_item',
              'move_item',
              'scale_item',
              'recolor_item',
              'remove_item',
              'resize_room',
              'auto_arrange',
            ],
          },
          color: { type: 'string' },
          secondaryColor: { type: 'string' },
          finish: { type: 'string' },
          wallSide: { type: 'string', enum: ['north', 'south', 'east', 'west'] },
          surfaceType: {
            type: 'string',
            enum: ['plaster', 'wallpaper', 'marble', 'stone', 'wood', 'tiles', 'concrete'],
          },
          roughness: { type: 'number' },
          materialType: {
            type: 'string',
            enum: ['default', 'fabric', 'linen', 'velvet', 'suede', 'leather', 'wood', 'brushed_metal', 'metal', 'glass', 'marble', 'granite', 'stone', 'concrete', 'ceramic', 'tiles', 'painted'],
          },
          accentWallSide: { type: 'string' },
          accentWallColor: { type: 'string' },
          material: { type: 'string' },
          colorTint: { type: 'string' },
          showCeiling: { type: 'boolean' },
          preset: { type: 'string' },
          brightness: { type: 'number' },
          exposure: { type: 'number' },
          warmth: { type: 'number' },
          assetId: { type: 'string' },
          newAssetId: { type: 'string' },
          targetItemId: { type: 'string' },
          targetCategory: { type: 'string' },
          itemId: { type: 'string' },
          variantId: { type: 'string' },
          x: { type: 'number' },
          y: { type: 'number' },
          z: { type: 'number' },
          rotationY: { type: 'number' },
          scale: { type: 'number' },
          width: { type: 'number' },
          length: { type: 'number' },
          height: { type: 'number' },
        },
        required: ['type'],
      },
    },
  },
  required: ['message', 'commands'],
};

const ALLOWED_IMAGE_MIMES = new Set<PhotoMimeType>(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_IMAGES = 6;
const MAX_IMAGE_BASE64_LEN = 3_600_000; // ~2.7 MB decoded per image
const MAX_TOTAL_IMAGE_BASE64_LEN = 6_000_000; // ~4.5 MB decoded combined

function validateImagePayload(
  raw: unknown
): { ok: true; images: { mime_type: PhotoMimeType; data: string }[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, error: 'Please upload at least one room photograph.' };
  }
  if (raw.length > MAX_UPLOAD_IMAGES) {
    return { ok: false, error: `Please upload at most ${MAX_UPLOAD_IMAGES} photographs.` };
  }
  const images: { mime_type: PhotoMimeType; data: string }[] = [];
  let totalLen = 0;
  for (const entry of raw) {
    const item = entry as { mimeType?: unknown; data?: unknown; base64?: unknown };
    const mime = typeof item?.mimeType === 'string' ? item.mimeType : '';
    const data = typeof item?.base64 === 'string' ? item.base64 : typeof item?.data === 'string' ? item.data : '';
    if (!ALLOWED_IMAGE_MIMES.has(mime as PhotoMimeType)) {
      return { ok: false, error: 'Only JPG, JPEG, PNG, and WEBP photographs are supported.' };
    }
    const clean = data.trim().replace(/\s+/g, '');
    if (!clean || clean.length > MAX_IMAGE_BASE64_LEN || !/^[A-Za-z0-9+/=]+$/.test(clean)) {
      return { ok: false, error: 'One or more uploaded photographs are invalid or too large.' };
    }
    totalLen += clean.length;
    if (totalLen > MAX_TOTAL_IMAGE_BASE64_LEN) {
      return { ok: false, error: 'Total uploaded image size is too large. Please upload fewer or smaller photos.' };
    }
    images.push({ mime_type: mime as PhotoMimeType, data: clean });
  }
  return { ok: true, images };
}


async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  const aiRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 30, label: 'AI' });
  const jobPollRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 180, label: 'job status' });
  const healthRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 6, label: 'AI health check' });

  app.get('/api/health', async (req, res) => {
    const shouldVerify = req.query.verify === '1' || req.query.verify === 'true';
    const health = shouldVerify
      ? await verifyGeminiConnectivity(false)
      : getGeminiStatusSnapshot();
    res.json({
      status: 'ok',
      ...health,
    });
  });

  app.post('/api/ai-health', healthRateLimit, async (req, res) => {
    const force = Boolean((req.body as { force?: unknown } | undefined)?.force);
    const health = await verifyGeminiConnectivity(force);
    res.status(health.aiVerified ? 200 : health.keyConfigured ? 502 : 503).json({
      status: health.aiVerified ? 'ok' : 'unavailable',
      ...health,
    });
  });

  app.post('/api/ai-design', aiRateLimit, async (req, res) => {
    const { prompt, scene } = (req.body ?? {}) as {
      prompt?: unknown;
      scene?: SceneDocument;
    };

    if (typeof prompt !== 'string' || prompt.trim().length === 0) {
      res.status(400).json({ error: 'Please enter a design instruction.' });
      return;
    }

    if (prompt.trim().length > 800) {
      res.status(400).json({ error: 'Please keep your design request under 800 characters.' });
      return;
    }

    if (!scene || !scene.dimensions || !Array.isArray(scene.items)) {
      res.status(400).json({ error: 'Current 3D room state is missing or invalid.' });
      return;
    }

    const ctx = getGeminiContext();
    if (!ctx) {
      res.status(503).json({
        error: getMissingKeyMessage('The AI Design Assistant'),
        code: 'missing_key',
      });
      return;
    }

    const sceneDigest = {
      name: scene.name,
      roomType: scene.roomType,
      dimensions: scene.dimensions,
      openings: scene.openings,
      surfaces: scene.surfaces,
      lighting: scene.lighting,
      items: scene.items.map((item) => ({
        id: item.id,
        assetId: item.assetId,
        name: item.name,
        category: item.category,
        x: Number(item.position.x.toFixed(2)),
        z: Number(item.position.z.toFixed(2)),
        width: item.dimensions.width,
        depth: item.dimensions.depth,
        rotationY: Number(item.rotationY.toFixed(2)),
        scale: item.scale,
        color: item.color,
        priceUsd: item.customPriceUsd ?? item.priceUsd,
        ...(item.locked ? { locked: true } : {}),
        ...(item.hidden ? { hidden: true } : {}),
      })),
    };

    try {
      const interaction = await ctx.ai.interactions.create({
        model: DEFAULT_GEMINI_MODEL,
        system_instruction: DESIGN_SYSTEM_INSTRUCTION,
        input: `Current 3D room state:\n${JSON.stringify(sceneDigest)}\n\nUser request:\n${prompt.trim()}`,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: RESPONSE_SCHEMA,
        },
      });
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'AI assistant returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        message?: string;
        budgetNote?: string;
        commands?: unknown[];
      };

      const validCommands: DesignCommand[] = [];
      if (Array.isArray(parsed.commands)) {
        for (const candidate of parsed.commands) {
          const validated = validateDesignCommand(candidate);
          if (validated) validCommands.push(validated);
        }
      }

      res.json({
        message: typeof parsed.message === 'string' ? parsed.message : 'Updated your 3D room.',
        budgetNote: typeof parsed.budgetNote === 'string' ? parsed.budgetNote : undefined,
        commands: validCommands,
        rejectedCount:
          Array.isArray(parsed.commands) ? parsed.commands.length - validCommands.length : 0,
      });
    } catch (err: unknown) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === 'upstream_error') {
        console.error('AI design error:', scrubSecrets(err instanceof Error ? err.message : classified.code));
      }
      res.status(classified.httpStatus).json({
        error: classified.message,
        code: classified.code,
      });
    }
  });

  const readJobToken = (req: express.Request): string | undefined => {
    const raw = req.headers['x-job-token'];
    return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
  };

  // Async Photo-to-3D job endpoints (return 202 immediately so HTTP connections never time out)
  app.post('/api/photo-jobs/analyze', aiRateLimit, (req, res) => {
    const body = (req.body ?? {}) as {
      images?: unknown;
      optionalDimensions?: { width?: number; length?: number; height?: number };
      notes?: unknown;
      clientRequestKey?: unknown;
    };

    const validated = validateImagePayload(body.images);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    if (!getGeminiContext()) {
      res.status(503).json({
        error: getMissingKeyMessage('Photo-to-3D vision analysis'),
        code: 'missing_key',
      });
      return;
    }

    const optionalDimensions =
      body.optionalDimensions && typeof body.optionalDimensions === 'object'
        ? {
            width: Number(body.optionalDimensions.width) || undefined,
            length: Number(body.optionalDimensions.length) || undefined,
            height: Number(body.optionalDimensions.height) || undefined,
          }
        : undefined;
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : '';
    const clientRequestKey =
      typeof body.clientRequestKey === 'string' ? body.clientRequestKey.trim() : undefined;

    const created = createAnalyzeJob(
      { images: validated.images, optionalDimensions, notes },
      clientRequestKey
    );
    res.status(created.deduplicated ? 200 : 202).json({
      jobId: created.jobId,
      ownerToken: created.ownerToken,
      job: created.job,
      deduplicated: created.deduplicated,
    });
  });

  app.post('/api/photo-jobs/generate', aiRateLimit, (req, res) => {
    const body = (req.body ?? {}) as {
      analysis?: PhotoRoomAnalysis;
      requirements?: PhotoDesignRequirements;
      clientRequestKey?: unknown;
    };

    if (!body.analysis || !body.analysis.dimensions || !Array.isArray(body.analysis.openings)) {
      res.status(400).json({ error: 'Verified room analysis is required before generating the 3D scene.' });
      return;
    }

    if (!getGeminiContext()) {
      res.status(503).json({
        error: getMissingKeyMessage('Photo-to-3D scene generation'),
        code: 'missing_key',
      });
      return;
    }

    const requirements: PhotoDesignRequirements = body.requirements ?? {
      instructions: '',
      roomType: 'auto',
      style: 'Modern Luxury',
      preferredColors: '',
      furniturePreferences: '',
      materialPreferences: '',
      preserveItems: '',
      removeItems: '',
    };
    const clientRequestKey =
      typeof body.clientRequestKey === 'string' ? body.clientRequestKey.trim() : undefined;

    const created = createGenerateJob(
      { analysis: body.analysis, requirements },
      clientRequestKey
    );
    res.status(created.deduplicated ? 200 : 202).json({
      jobId: created.jobId,
      ownerToken: created.ownerToken,
      job: created.job,
      deduplicated: created.deduplicated,
    });
  });

  app.get('/api/photo-jobs/:jobId', jobPollRateLimit, (req, res) => {
    const result = getJobSnapshotForOwner(req.params.jobId, readJobToken(req));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ job: result.job });
  });

  app.post('/api/photo-jobs/:jobId/cancel', jobPollRateLimit, (req, res) => {
    const result = cancelJobForOwner(req.params.jobId, readJobToken(req));
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ job: result.job });
  });

  app.post('/api/photo-jobs/:jobId/retry', aiRateLimit, (req, res) => {
    const ownerToken = readJobToken(req);
    const result = retryJobForOwner(req.params.jobId, ownerToken);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.status(202).json({
      jobId: result.job.jobId,
      ownerToken,
      job: result.job,
    });
  });

  // Legacy synchronous routes now delegate to the same fast, cached, retried engine
  app.post('/api/photo-analyze', aiRateLimit, async (req, res) => {
    const body = (req.body ?? {}) as {
      images?: unknown;
      optionalDimensions?: { width?: number; length?: number; height?: number };
      notes?: unknown;
    };

    const validated = validateImagePayload(body.images);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const ctx = getGeminiContext();
    if (!ctx) {
      res.status(503).json({
        error: getMissingKeyMessage('Photo-to-3D vision analysis'),
        code: 'missing_key',
      });
      return;
    }

    const userDims =
      body.optionalDimensions && typeof body.optionalDimensions === 'object'
        ? {
            width: Number(body.optionalDimensions.width) || undefined,
            length: Number(body.optionalDimensions.length) || undefined,
            height: Number(body.optionalDimensions.height) || undefined,
          }
        : undefined;
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 600) : '';

    try {
      const { analysis, geminiMs, cacheHit, modelUsed } = await executeFastPhotoAnalysis({
        images: validated.images,
        optionalDimensions: userDims,
        notes,
      });
      res.json({ analysis, timings: { geminiMs, cacheHit, modelUsed } });
    } catch (err: unknown) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === 'upstream_error') {
        console.error('Photo analysis error:', scrubSecrets(err instanceof Error ? err.message : classified.code));
      }
      res.status(classified.httpStatus).json({
        error: classified.message,
        code: classified.code,
        ...(classified.upstreamStatus !== undefined ? { upstreamStatus: classified.upstreamStatus } : {}),
      });
    }
  });

  app.post('/api/photo-generate-scene', aiRateLimit, async (req, res) => {
    const body = (req.body ?? {}) as {
      analysis?: PhotoRoomAnalysis;
      requirements?: PhotoDesignRequirements;
    };

    if (!body.analysis || !body.analysis.dimensions || !Array.isArray(body.analysis.openings)) {
      res.status(400).json({ error: 'Verified room analysis is required before generating the 3D scene.' });
      return;
    }

    const ctx = getGeminiContext();
    if (!ctx) {
      res.status(503).json({
        error: getMissingKeyMessage('Photo-to-3D scene generation'),
        code: 'missing_key',
      });
      return;
    }

    const reqInfo = body.requirements ?? {
      instructions: '',
      roomType: 'auto',
      style: 'Modern Luxury',
      preferredColors: '',
      furniturePreferences: '',
      materialPreferences: '',
      preserveItems: '',
      removeItems: '',
    };

    try {
      const { result, geminiMs, assemblyMs, cacheHit, modelUsed } = await executeFastPhotoSceneGen({
        analysis: body.analysis,
        requirements: reqInfo,
      });
      res.json({ ...result, timings: { geminiMs, assemblyMs, cacheHit, modelUsed } });
    } catch (err: unknown) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === 'upstream_error') {
        console.error('Photo generate scene error:', scrubSecrets(err instanceof Error ? err.message : classified.code));
      }
      res.status(classified.httpStatus).json({
        error: classified.message,
        code: classified.code,
        ...(classified.upstreamStatus !== undefined ? { upstreamStatus: classified.upstreamStatus } : {}),
      });
    }
  });

  const MOODBOARD_INSTRUCTION = `You are the senior interior design director inside GRUHABUDDY.
Create a coordinated architectural moodboard as JSON matching the schema.
Always prioritize exact IDs from the GRUHABUDDY library below whenever possible:
- Wall finishes (wallFinishId): ${VALID_WALLS}
- Floor materials (floorMaterialId): ${VALID_FLOORS}
- Lighting presets (suggestedLightingPreset): ${VALID_LIGHTS}
- 3D Assets (assetId):
${VALID_ASSETS_SUMMARY}
Include 8 to 9 coordinated elements spanning: wall, flooring, furniture (2 items), lighting, fabric, material, and decor (2 items).
Keep descriptions crisp, warm, and practical. Respect the user's style, preferred colours, room type, and target budget.`;

  const MOODBOARD_SCHEMA = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summary: { type: 'string' },
      suggestedLightingPreset: {
        type: 'string',
        enum: [
          'morning_daylight',
          'afternoon_sunlight',
          'golden_hour',
          'evening_warm',
          'night_time',
          'studio_neutral',
        ],
      },
      recommendations: { type: 'array', items: { type: 'string' } },
      elements: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            kind: {
              type: 'string',
              enum: ['wall', 'flooring', 'furniture', 'lighting', 'fabric', 'material', 'decor'],
            },
            label: { type: 'string' },
            title: { type: 'string' },
            description: { type: 'string' },
            colorHex: { type: 'string' },
            secondaryHex: { type: 'string' },
            assetId: { type: 'string' },
            floorMaterialId: { type: 'string' },
            wallFinishId: { type: 'string' },
            variantId: { type: 'string' },
            materialType: {
              type: 'string',
              enum: ['default', 'fabric', 'linen', 'velvet', 'suede', 'leather', 'wood', 'brushed_metal', 'metal', 'glass', 'marble', 'granite', 'stone', 'concrete', 'ceramic', 'tiles', 'painted'],
            },
            estimatedPriceUsd: { type: 'number' },
          },
          required: ['kind', 'label', 'title', 'description', 'colorHex'],
        },
      },
    },
    required: ['title', 'summary', 'suggestedLightingPreset', 'recommendations', 'elements'],
  };

  app.post('/api/moodboard', aiRateLimit, async (req, res) => {
    const body = (req.body ?? {}) as {
      style?: unknown;
      roomType?: unknown;
      preferredColors?: unknown;
      budgetUsd?: unknown;
      notes?: unknown;
    };

    const validRooms = new Set<RoomCategory>([
      'living',
      'bedroom',
      'kitchen',
      'dining',
      'bathroom',
      'office',
      'study',
      'studio',
    ]);
    const style = typeof body.style === 'string' && body.style.trim() ? body.style.trim().slice(0, 60) : 'Modern Luxury';
    const roomType: RoomCategory =
      typeof body.roomType === 'string' && validRooms.has(body.roomType as RoomCategory)
        ? (body.roomType as RoomCategory)
        : 'living';
    const preferredColors = Array.isArray(body.preferredColors)
      ? body.preferredColors.filter((c): c is string => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.trim())).slice(0, 6)
      : [];
    const budgetUsd =
      typeof body.budgetUsd === 'number' && Number.isFinite(body.budgetUsd) && body.budgetUsd > 0
        ? Math.min(500000, Math.round(body.budgetUsd))
        : undefined;
    const notes = typeof body.notes === 'string' ? body.notes.trim().slice(0, 400) : '';

    const ctx = getGeminiContext();
    if (!ctx) {
      res.status(503).json({
        error: getMissingKeyMessage('AI moodboard generation'),
        code: 'missing_key',
      });
      return;
    }

    try {
      const interaction = await ctx.ai.interactions.create({
        model: DEFAULT_GEMINI_MODEL,
        system_instruction: MOODBOARD_INSTRUCTION,
        input: `Generate a moodboard for:\n- Style: ${style}\n- Room type: ${roomType}\n- Preferred colours: ${preferredColors.length > 0 ? preferredColors.join(', ') : 'Designer choice'}\n- Target budget (USD): ${budgetUsd ? `$${budgetUsd}` : 'Flexible'}\n- Notes: ${notes || 'None'}`,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: MOODBOARD_SCHEMA,
        },
      });
      recordGeminiSuccess(ctx.keyHash, ctx.keySource);

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Moodboard generator returned an empty response. Please try again.' });
        return;
      }

      const parsed = JSON.parse(rawText);
      const moodboard = sanitizeMoodboard(parsed, { style, roomType, preferredColors, budgetUsd, notes });
      res.json({ moodboard });
    } catch (err: unknown) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === 'upstream_error') {
        console.error('Moodboard error:', scrubSecrets(err instanceof Error ? err.message : classified.code));
      }
      res.status(classified.httpStatus).json({
        error: classified.message,
        code: classified.code,
      });
    }
  });

  // --- Firebase Authentication & Server-Enforced RBAC Routes ---
  app.get('/api/auth/config', (_req, res) => {
    res.json(getFirebaseServerSummary());
  });

  app.get('/api/auth/me', requireFirebaseAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.get('/api/admin/overview', requireAdmin, (req: AuthenticatedRequest, res) => {
    res.json({
      authorized: true,
      admin: req.authUser,
      server: getFirebaseServerSummary(),
      verifiedAt: new Date().toISOString(),
    });
  });

  // --- Model Context Protocol (MCP 2025-03-26) HTTP JSON-RPC Server ---
  const mcpRateLimit = createRateLimiter({ windowMs: 60_000, maxRequests: 90, label: 'MCP' });

  async function resolveOptionalAuthUser(req: express.Request): Promise<VerifiedAuthUser | null> {
    try {
      return await verifyFirebaseBearerToken(req);
    } catch {
      return null;
    }
  }

  function sanitizeActiveRoomSummary(raw: unknown): McpExecutionContext['activeRoomSummary'] {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const obj = raw as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Number(v.toFixed(2)) : undefined);
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
    return {
      name: str(obj.name, 80),
      roomType: str(obj.roomType, 32),
      width: num(obj.width),
      length: num(obj.length),
      height: num(obj.height),
      itemCount: typeof obj.itemCount === 'number' && Number.isFinite(obj.itemCount) ? Math.max(0, Math.round(obj.itemCount)) : undefined,
      floorMaterial: str(obj.floorMaterial, 40),
      wallFinish: str(obj.wallFinish, 40),
      lightingPreset: str(obj.lightingPreset, 40),
      estimatedTotalUsd: num(obj.estimatedTotalUsd),
    };
  }

  app.get('/api/mcp', mcpRateLimit, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(getMcpManifest());
  });

  app.post('/api/mcp', mcpRateLimit, async (req, res) => {
    const authUser = await resolveOptionalAuthUser(req);
    const { status, response } = handleMcpJsonRpc(req.body, { authUser });
    if (response === null) {
      res.status(status).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json(response);
  });

  // --- Site-Wide GruhaBuddy Chatbot powered by Gemini + MCP Tools ---
  const CHAT_SYSTEM_INSTRUCTION = `You are the GruhaBuddy Studio Concierge — a warm, concise, knowledgeable interior design assistant built directly into GRUHABUDDY.
You are connected to the GruhaBuddy Model Context Protocol (MCP) toolset. Use MCP tools whenever a question asks about catalog furniture, pricing, materials, wall colors, lighting presets, room templates, budget estimates, the user's current active room, studio pages, or account/RBAC help.
Guidelines:
- Keep answers crisp, helpful, and easy to scan (short paragraphs or compact bullet lists; avoid wide markdown tables because replies appear inside a compact side drawer).
- When citing furniture or material prices, use exact USD figures returned by MCP tools.
- When helpful, call navigate_to_section so the user gets a one-click button to jump right into that page (never suggest admin unless the caller is verified ADMIN).
- Never invent catalog items, private user records, or API keys.
- If a user wants to edit the active 3D scene directly, mention they can open the 3D Studio's AI Design tab or use the navigation button you provide.`;

  app.post('/api/chat', aiRateLimit, async (req, res) => {
    const body = (req.body ?? {}) as {
      messages?: unknown;
      context?: { currentSection?: unknown; activeRoomSummary?: unknown };
    };

    if (!Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Please send at least one message.' });
      return;
    }

    const sanitizedMessages = body.messages
      .slice(-12)
      .map((entry) => {
        const obj = entry as { role?: unknown; text?: unknown };
        const role = obj?.role === 'assistant' ? 'assistant' : 'user';
        const text = typeof obj?.text === 'string' ? obj.text.trim().slice(0, 1000) : '';
        return text ? { role, text } : null;
      })
      .filter((m): m is { role: 'user' | 'assistant'; text: string } => m !== null);

    if (sanitizedMessages.length === 0 || sanitizedMessages[sanitizedMessages.length - 1].role !== 'user') {
      res.status(400).json({ error: 'Please enter a valid message.' });
      return;
    }

    const ctx = getGeminiContext();
    if (!ctx) {
      res.status(503).json({
        error: getMissingKeyMessage('The GruhaBuddy Studio Chatbot'),
        code: 'missing_key',
      });
      return;
    }

    const authUser = await resolveOptionalAuthUser(req);
    const currentSection =
      typeof body.context?.currentSection === 'string'
        ? body.context.currentSection.trim().slice(0, 32)
        : 'landing';
    const activeRoomSummary = sanitizeActiveRoomSummary(body.context?.activeRoomSummary);
    const mcpCtx: McpExecutionContext = { authUser, currentSection, activeRoomSummary };

    const geminiTools = toGeminiFunctionTools();
    const systemInstruction = `${CHAT_SYSTEM_INSTRUCTION}\n\nCurrent UI section: ${currentSection}\nVisitor auth status: ${
      authUser ? `${authUser.role} (verified=${authUser.emailVerified})` : 'VISITOR (not signed in)'
    }`;

    const initialInput = sanitizedMessages.map((m) => ({
      type: m.role === 'user' ? ('user_input' as const) : ('model_output' as const),
      content: [{ type: 'text' as const, text: m.text }],
    }));

    const toolTraces: Array<{
      name: string;
      arguments: Record<string, unknown>;
      summary: string;
      isError?: boolean;
      resultPreview: string;
    }> = [];
    const suggestedActions: Array<{ label: string; section: NavSectionId }> = [];

    const requestAbort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) requestAbort.abort();
    });

    try {
      let historySteps: Array<Record<string, unknown>> = initialInput;
      let latestInteraction = await ctx.ai.interactions.create(
        {
          model: DEFAULT_GEMINI_MODEL,
          system_instruction: systemInstruction,
          input: historySteps as never,
          tools: geminiTools as never,
          store: false,
          generation_config: { thinking_level: 'minimal' },
        },
        {
          timeout_ms: 20_000,
          retries: { strategy: 'none' },
          signal: requestAbort.signal,
        }
      );

      const MAX_TOOL_ROUNDS = 2;
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const steps = (latestInteraction.steps ?? []) as Array<Record<string, unknown>>;
        const fnCalls = steps.filter((s) => s.type === 'function_call');
        if (fnCalls.length === 0) break;

        const fnResults: Array<Record<string, unknown>> = [];
        for (const call of fnCalls) {
          const callName = typeof call.name === 'string' ? call.name : '';
          const callId = typeof call.id === 'string' ? call.id : `call_${round}_${fnResults.length}`;
          const callArgs =
            call.arguments && typeof call.arguments === 'object' && !Array.isArray(call.arguments)
              ? (call.arguments as Record<string, unknown>)
              : {};

          const executed = executeMcpTool(callName, callArgs, mcpCtx);
          if (executed.suggestedAction && !suggestedActions.some((a) => a.section === executed.suggestedAction!.section)) {
            suggestedActions.push(executed.suggestedAction);
          }

          const rawResultText = executed.content.map((c) => c.text).join('\n');
          toolTraces.push({
            name: callName,
            arguments: callArgs,
            summary: executed.summary,
            ...(executed.isError ? { isError: true } : {}),
            resultPreview: rawResultText.slice(0, 600),
          });

          fnResults.push({
            type: 'function_result',
            call_id: callId,
            name: callName,
            result: rawResultText,
          });
        }

        historySteps = [...historySteps, ...steps, ...fnResults];
        latestInteraction = await ctx.ai.interactions.create(
          {
            model: DEFAULT_GEMINI_MODEL,
            system_instruction: systemInstruction,
            input: historySteps as never,
            tools: geminiTools as never,
            store: false,
            generation_config: { thinking_level: 'minimal' },
          },
          {
            timeout_ms: 20_000,
            retries: { strategy: 'none' },
            signal: requestAbort.signal,
          }
        );
      }

      recordGeminiSuccess(ctx.keyHash, ctx.keySource);
      const replyText =
        latestInteraction.output_text?.trim() ||
        'I checked the studio tools for you. Could you share a bit more detail about the room or style you have in mind?';

      res.json({
        reply: replyText,
        toolCalls: toolTraces,
        suggestedActions,
      });
    } catch (err: unknown) {
      const classified = classifyGeminiError(err);
      recordGeminiFailure(ctx.keyHash, ctx.keySource, classified);
      if (classified.code === 'upstream_error') {
        console.error('Chatbot error:', scrubSecrets(err instanceof Error ? err.message : classified.code));
      }
      res.status(classified.httpStatus).json({
        error: classified.message,
        code: classified.code,
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GRUHABUDDY server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
