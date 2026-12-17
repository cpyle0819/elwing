import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { buildRouter } from '../dist/tools.js';
import { localFixture } from './local-fixture.mjs';

const limit = 5 * 1024 * 1024;
const size = (output) => Buffer.byteLength(JSON.stringify(output));

for (const format of ['png', 'svg']) {
  test(`${format} download metadata cannot reject an embedded export within the size limit`, async (t) => {
    const { store, owner } = await localFixture(t);
    let bytes = Buffer.from('x');
    let retain = false;
    let retentionCalls = 0;
    const download = {
      downloadUrl: `https://example.test/exports/${'a'.repeat(200)}/diagram.${format}`,
      sha256: 'a'.repeat(64),
    };
    const server = buildRouter(owner, {
      store,
      exporter: async () => ({
        data: bytes.toString('base64'),
        mimeType: format === 'png' ? 'image/png' : 'image/svg+xml',
        filename: `diagram.${format}`,
        width: 1,
        height: 1,
      }),
      retainExport: async () => {
        retentionCalls++;
        return retain ? download : undefined;
      },
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: 'export-retention-limit', version: '1' });
    await client.connect(clientTransport);
    t.after(async () => {
      await client.close();
      await server.close();
    });
    const { diagramId } = (
      await client.callTool({
        name: 'elwing_create_diagram',
        arguments: { title: 'Response limit', mutationId: crypto.randomUUID() },
      })
    ).structuredContent;
    const exportDiagram = () =>
      client.callTool({
        name: 'elwing_export_diagram',
        arguments: { diagramId, format },
      });
    const probe = await exportDiagram();
    const overhead =
      size(probe) - (format === 'png' ? bytes.toString('base64').length : bytes.length);
    const payloadSize = limit - overhead - 100;
    bytes = Buffer.alloc(format === 'png' ? Math.floor(payloadSize / 4) * 3 : payloadSize, 'x');
    const embedded = await exportDiagram();
    assert.ok(!embedded.isError);
    assert.ok(size(embedded) <= limit && size(embedded) > limit - 104);

    retain = true;
    const retained = await exportDiagram();
    assert.ok(
      !retained.isError,
      'Optional download metadata must not fail a valid embedded export',
    );
    assert.deepEqual(retained, embedded, 'Keep the original metadata and exact embedded bytes');

    bytes = Buffer.from('small export');
    const small = await exportDiagram();
    assert.ok(!small.isError);
    assert.equal(small.structuredContent.downloadUrl, download.downloadUrl);
    assert.equal(JSON.parse(small.content[0].text).sha256, download.sha256);
    assert.ok(size(small) <= limit);

    bytes = Buffer.alloc(limit, 'x');
    const callsBeforeOversize = retentionCalls;
    const oversized = await exportDiagram();
    assert.equal(oversized.isError, true);
    assert.equal(oversized.structuredContent.code, 'LIMIT_EXCEEDED');
    assert.equal(retentionCalls, callsBeforeOversize, 'Reject oversized exports before retention');
  });
}
