import test from 'node:test';
import assert from 'node:assert/strict';
import { applyOperations } from '../operations/diagram-operations.js';
import { allowedNodeRelationships, relationshipEvidence } from '../catalog/relationship-rules.js';
import { checkReadability, readabilityGuide } from '../operations/readability.js';
import { starter } from '../diagram/model.js';
import { operationsSchema } from '../operations/operations-schema.js';
import { readFileSync } from 'node:fs';

const services = JSON.parse(
  readFileSync(new URL('../catalog/services.json', import.meta.url), 'utf8'),
);
const ids = services.map((service) => service.id);
const blank = { version: 1, title: 'Blank', nodes: [], edges: [] };

// A failed operation rejects the complete batch without altering any part of the input diagram.
test('agent batches roll back all changes when an operation is invalid', () => {
  const original = starter();
  const before = structuredClone(original);
  assert.throws(
    () =>
      applyOperations(
        original,
        [
          { op: 'upsert_node', id: 'fn', name: 'Changed worker' },
          { op: 'upsert_edge', id: 'bad', source: 'fn', target: 'missing', verb: 'invokes' },
        ],
        ids,
      ),
    /source and target/,
  );
  assert.deepEqual(original, before);
});

// A targeted edit preserves unrelated nodes, IDs, manual geometry, icons, and connection details.
test('agent patches preserve unspecified resource and connection fields', () => {
  const original = starter();
  original.nodes[2].width = 250;
  original.nodes[2].height = 180;
  const result = applyOperations(
    original,
    [{ op: 'upsert_node', id: 'fn', name: 'Checkout worker' }],
    ids,
  );
  assert.deepEqual(
    result.nodes.filter((node) => node.id !== 'fn'),
    original.nodes.filter((node) => node.id !== 'fn'),
  );
  assert.deepEqual(result.edges, original.edges);
  assert.deepEqual(
    result.nodes.find((node) => node.id === 'fn'),
    { ...original.nodes[2], name: 'Checkout worker' },
  );
});

// Node type changes revalidate incident edges, while unrelated edits retain existing notation.
test('agent edits revalidate changed edge semantics and preserve untouched existing edges', () => {
  const original = starter();
  original.edges[0].verb = 'writes to';
  assert.doesNotThrow(() =>
    applyOperations(original, [{ op: 'upsert_node', id: 'db', x: 950 }], ids),
  );
  assert.throws(
    () => applyOperations(original, [{ op: 'upsert_node', id: 'fn', service: 'cloudfront' }], ids),
    /not documented/,
  );
  assert.throws(
    () =>
      applyOperations(
        starter(),
        [{ op: 'upsert_edge', id: 'invalid', source: 'db', target: 'cdn', verb: 'invokes' }],
        ids,
      ),
    /not documented/,
  );
});

// Group moves translate members and removing a group preserves those resources and their identities.
test('agent grouping and movement follow editor group semantics', () => {
  const grouped = applyOperations(
    starter(),
    [{ op: 'set_group', id: 'checkout', name: 'Checkout', members: ['fn', 'db'] }],
    ids,
  );
  const group = grouped.nodes.find((node) => node.id === 'checkout');
  const moved = applyOperations(
    grouped,
    [{ op: 'move_group', id: 'checkout', x: group.x + 100, y: group.y + 50 }],
    ids,
  );
  assert.equal(
    moved.nodes.find((node) => node.id === 'fn').x,
    grouped.nodes.find((node) => node.id === 'fn').x + 100,
  );
  const ungrouped = applyOperations(moved, [{ op: 'remove_node', id: 'checkout' }], ids);
  assert.equal(ungrouped.nodes.length, 6);
  assert.equal(ungrouped.nodes.find((node) => node.id === 'fn').groupId, undefined);
  assert.throws(
    () =>
      applyOperations(
        grouped,
        [{ op: 'set_group', id: 'nested', name: 'Nested', members: ['checkout'] }],
        ids,
      ),
    /Nested/,
  );
});

// Layout findings point to concrete objects without rewriting the architecture or claiming optimality.
test('readability diagnostics identify overlap, vague labels, and ambiguous names', () => {
  const diagram = {
    ...blank,
    nodes: [
      { id: 'a', service: 'custom', name: 'Worker', x: 0, y: 0 },
      { id: 'b', service: 'custom', name: 'Worker', x: 30, y: 30 },
    ],
    edges: [{ id: 'e', source: 'a', target: 'b', verb: 'custom', label: 'uses' }],
  };
  const before = structuredClone(diagram);
  const findings = checkReadability(diagram);
  assert.equal(findings.heuristic, true);
  for (const code of ['overlapping_resources', 'duplicate_name', 'vague_operation'])
    assert.ok(findings.findings.some((item) => item.code === code));
  assert.deepEqual(diagram, before);
  assert.match(readabilityGuide, /never reverse a true operation/);
});

// A service pair lookup returns the catalog's actual allowed labels rather than invented AWS relationships.
test('agent catalog returns documented directional relationships', () => {
  const source = { service: 'lambda' };
  const target = { service: 'dynamodb' };
  const result = {
    relationships: allowedNodeRelationships(source, target).map((verb) => ({
      verb,
      evidence: relationshipEvidence(source.service, verb, target.service),
    })),
  };
  assert.ok(result.relationships.some((row) => row.verb === 'writes to'));
  assert.ok(result.relationships.every((row) => row.evidence.length));
});

const edgeById = (diagram, id) => diagram.edges.find((edge) => edge.id === id);
const colourError = /Invalid connection colour/;

// Edge colours normalise to lower-case #rrggbb and survive updates that leave color out.
test('upsert_edge sets, keeps, replaces and clears a connection colour', () => {
  const original = starter();
  original.edges[1].waypoints = [{ x: 300, y: 40 }];
  const created = applyOperations(
    original,
    [
      {
        op: 'upsert_edge',
        id: 'reads',
        source: 'fn',
        target: 'db',
        verb: 'reads from',
        color: '#ABC',
      },
    ],
    ids,
  );
  assert.equal(edgeById(created, 'reads').color, '#aabbcc');
  const recoloured = applyOperations(
    original,
    [
      {
        op: 'upsert_edge',
        id: 'e2',
        source: 'api',
        target: 'fn',
        verb: 'invokes',
        color: '#C2410C',
      },
    ],
    ids,
  );
  assert.deepEqual(edgeById(recoloured, 'e2'), { ...original.edges[1], color: '#c2410c' });
  const kept = applyOperations(
    recoloured,
    [{ op: 'upsert_edge', id: 'e2', source: 'api', target: 'fn', verb: 'invokes' }],
    ids,
  );
  assert.equal(edgeById(kept, 'e2').color, '#c2410c');
  assert.deepEqual(edgeById(kept, 'e2').waypoints, [{ x: 300, y: 40 }]);
  const replaced = applyOperations(
    kept,
    [{ op: 'upsert_edge', id: 'e2', source: 'api', target: 'fn', verb: 'invokes', color: '#123' }],
    ids,
  );
  assert.equal(edgeById(replaced, 'e2').color, '#112233');
  const cleared = applyOperations(
    replaced,
    [{ op: 'upsert_edge', id: 'e2', source: 'api', target: 'fn', verb: 'invokes', color: null }],
    ids,
  );
  assert.equal('color' in edgeById(cleared, 'e2'), false);
  assert.deepEqual(edgeById(cleared, 'e2'), original.edges[1]);
});

// set_edge_color touches only the colour and reports missing edges with the usual wording.
test('set_edge_color sets and clears only the colour', () => {
  const original = starter();
  original.edges[2].waypoints = [{ x: 500, y: 90 }];
  const coloured = applyOperations(
    original,
    [{ op: 'set_edge_color', id: 'e3', color: '#C41' }],
    ids,
  );
  assert.deepEqual(edgeById(coloured, 'e3'), { ...original.edges[2], color: '#cc4411' });
  assert.deepEqual(
    coloured.edges.filter((edge) => edge.id !== 'e3'),
    original.edges.filter((edge) => edge.id !== 'e3'),
  );
  assert.deepEqual(coloured.nodes, original.nodes);
  const cleared = applyOperations(coloured, [{ op: 'set_edge_color', id: 'e3', color: null }], ids);
  assert.deepEqual(cleared, original);
  assert.throws(
    () => applyOperations(original, [{ op: 'set_edge_color', id: 'nope', color: '#123456' }], ids),
    /Connection nope does not exist/,
  );
});

// Invalid colours reject the whole batch through either operation without changing the input.
test('invalid connection colours roll back the batch', () => {
  for (const color of ['red', '#12', '#123456;stroke:red', 7, {}]) {
    for (const change of [
      { op: 'set_edge_color', id: 'e2', color },
      { op: 'upsert_edge', id: 'e2', source: 'api', target: 'fn', verb: 'invokes', color },
    ]) {
      const original = starter();
      const before = structuredClone(original);
      assert.throws(
        () =>
          applyOperations(
            original,
            [{ op: 'upsert_node', id: 'fn', name: 'Changed worker' }, change],
            ids,
          ),
        colourError,
      );
      assert.deepEqual(original, before);
    }
  }
});

// Colour is not notation: retained unsupported edges can be recoloured but not restated.
test('retained unsupported edges accept a colour without a catalog re-check', () => {
  const original = starter();
  original.edges[0].verb = 'writes to';
  const coloured = applyOperations(
    original,
    [{ op: 'set_edge_color', id: 'e1', color: '#c2410c' }],
    ids,
  );
  assert.deepEqual(edgeById(coloured, 'e1'), { ...original.edges[0], color: '#c2410c' });
  assert.throws(
    () =>
      applyOperations(
        original,
        [
          {
            op: 'upsert_edge',
            id: 'e1',
            source: 'cdn',
            target: 'api',
            verb: 'writes to',
            color: '#c2410c',
          },
        ],
        ids,
      ),
    /not documented/,
  );
});

// Arranging keeps colours, and repeating the current colour changes nothing.
test('connection colours survive arrange and repeat without change', () => {
  const coloured = applyOperations(
    starter(),
    [{ op: 'set_edge_color', id: 'e2', color: '#c2410c' }],
    ids,
  );
  const arranged = applyOperations(coloured, [{ op: 'arrange' }], ids);
  assert.equal(edgeById(arranged, 'e2').color, '#c2410c');
  assert.deepEqual(
    applyOperations(coloured, [{ op: 'set_edge_color', id: 'e2', color: '#C2410C' }], ids),
    coloured,
  );
});

// The advertised schema accepts hex strings or null for both colour fields.
test('edge colour schemas accept hex or null and set_edge_color requires both fields', () => {
  const variant = (op) => operationsSchema.items.oneOf.find((v) => v.properties.op.const === op);
  const upsert = variant('upsert_edge');
  const set = variant('set_edge_color');
  assert.deepEqual(upsert.required, ['op', 'id', 'source', 'target', 'verb']);
  assert.deepEqual(set.required, ['op', 'id', 'color']);
  assert.equal(set.additionalProperties, false);
  for (const schema of [upsert.properties.color, set.properties.color]) {
    const [hex, empty] = schema.anyOf;
    const pattern = new RegExp(hex.pattern);
    for (const value of ['#1d8', '#1D8102']) assert.ok(pattern.test(value), value);
    assert.ok(!pattern.test('green'));
    assert.ok(!pattern.test('#1d81'));
    assert.deepEqual(empty, { type: 'null' });
  }
});
