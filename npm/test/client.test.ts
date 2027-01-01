import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { Client } from '../src/client.ts';

let requests: string[] = [];
let url = '';

const server = createServer((request, response) => {
  requests.push(`${request.url} ${request.headers.authorization ?? 'anonymous'}`);
  if (request.url === '/moved') response.writeHead(302, { Location: '/here' }).end();
  else response.writeHead(request.url === '/here' ? 200 : 404).end('{"a":1}');
});

before(async () => {
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => { server.close(); });

test('answers are cached, and the token stays with GitHub', async () => {
  requests = [];
  const client = new Client({ token: 'secret' });

  assert.deepEqual(await client.json({ url: `${url}/moved` }), { a: 1 });
  assert.deepEqual(await client.json({ url: `${url}/moved` }), { a: 1 });
  assert.deepEqual(requests, ['/moved anonymous', '/here anonymous']);
});

test('a lookup that fails is empty', async () => {
  const client = new Client({ token: '' });

  assert.equal(await client.text({ url: `${url}/nowhere` }), '');
  assert.equal(await client.json({ url: 'http://127.0.0.1:1/' }), undefined);
  assert.equal(await client.exists('no url'), false);
});
