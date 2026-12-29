import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MCP_PROTOCOL_VERSION,
  executeMcpTool,
  handleMcpJsonRpc,
  readMcpResource,
  toGeminiFunctionTools,
} from './mcp.ts';

test('MCP initialize, ping, tools/list, resources/list, prompts/list return valid JSON-RPC 2.0', () => {
  const init = handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'initialize' });
  assert.equal(init.status, 200);
  const initResult = (init.response?.result ?? {}) as Record<string, unknown>;
  assert.equal(initResult.protocolVersion, MCP_PROTOCOL_VERSION);

  const ping = handleMcpJsonRpc({ jsonrpc: '2.0', id: 2, method: 'ping' });
  assert.deepEqual(ping.response?.result, {});

  const list = handleMcpJsonRpc({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
  const tools = ((list.response?.result as { tools?: unknown[] })?.tools ?? []) as Array<{ name: string }>;
  assert.ok(tools.some((t) => t.name === 'search_catalog'));
  assert.ok(tools.some((t) => t.name === 'estimate_room_budget'));

  const notif = handleMcpJsonRpc({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(notif.status, 202);
  assert.equal(notif.response, null);
});

test('MCP search_catalog, list_room_templates, estimate_room_budget execute against real data', () => {
  const search = executeMcpTool('search_catalog', { query: 'sofa', maxPriceUsd: 4000 });
  assert.equal(search.isError, undefined);
  const sc = search.structuredContent as { count: number; items: Array<{ id: string }> };
  assert.ok(sc.count >= 1);
  assert.ok(sc.items.some((i) => i.id.includes('sofa')));

  const templates = executeMcpTool('list_room_templates', { roomType: 'living' });
  const tc = templates.structuredContent as { count: number };
  assert.ok(tc.count >= 1);

  const budget = executeMcpTool('estimate_room_budget', {
    items: [{ assetId: 'asset_sofa_3', quantity: 1 }],
    includeInstallation: true,
  });
  const bc = budget.structuredContent as { subtotalUsd: number; installationUsd: number; totalUsd: number };
  assert.equal(bc.subtotalUsd, 2650);
  assert.equal(bc.installationUsd, Math.round(2650 * 0.15));
  assert.equal(bc.totalUsd, bc.subtotalUsd + bc.installationUsd);
});

test('MCP guards invalid requests, admin navigation, unknown tools, and resources', () => {
  const invalid = handleMcpJsonRpc({ id: 9, method: 'ping' });
  assert.equal(invalid.status, 400);

  const unknownMethod = handleMcpJsonRpc({ jsonrpc: '2.0', id: 10, method: 'does/not_exist' });
  assert.equal((unknownMethod.response?.error as { code: number }).code, -32601);

  const unknownTool = executeMcpTool('arbitrary_shell', { cmd: 'ls' });
  assert.equal(unknownTool.isError, true);

  const deniedAdminNav = executeMcpTool('navigate_to_section', { section: 'admin' }, { authUser: null });
  assert.equal(deniedAdminNav.isError, true);

  const allowedAdminNav = executeMcpTool('navigate_to_section', { section: 'admin' }, {
    authUser: { uid: 'a1', email: 'a@x.com', emailVerified: true, role: 'ADMIN', isAdmin: true, authSource: 'admin_emails' },
  });
  assert.equal(allowedAdminNav.isError, undefined);
  assert.equal(allowedAdminNav.suggestedAction?.section, 'admin');

  const res = readMcpResource('gruhabuddy://materials');
  assert.ok(res && res.contents.length === 1);
  assert.equal(readMcpResource('gruhabuddy://missing'), null);
});

test('toGeminiFunctionTools outputs valid lowercase JSON Schema tool declarations', () => {
  const geminiTools = toGeminiFunctionTools();
  assert.ok(geminiTools.length >= 6);
  for (const t of geminiTools) {
    assert.equal(t.type, 'function');
    assert.equal(t.parameters.type, 'object');
    assert.ok(t.name.length > 0 && t.description.length > 0);
  }
});
