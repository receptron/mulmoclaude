import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import express from "express";
import { openHtmlFile } from "../../../server/utils/files/htmlFileTarget.js";
import { sendHtmlFile } from "../../../server/utils/files/htmlFileResponse.js";

const CSP = "default-src 'none'";
const PAGE = "<html><body><p>hi</p></body></html>";
const IMAGE = Buffer.from([0xff, 0xd8, 0x00, 0x80]);
const EXTENSION = /\.(html?|png|jpe?g)$/i;

describe("sendHtmlFile", () => {
  let dir: string;
  let server: http.Server;
  const get = async (name: string): Promise<Response> => {
    const address = server.address();
    assert.ok(address !== null && typeof address === "object");
    return fetch(`http://127.0.0.1:${address.port}/${name}`);
  };

  before(async () => {
    dir = await realpath(await mkdtemp(path.join(tmpdir(), "mulmo-htmlresponse-")));
    await writeFile(path.join(dir, "page.html"), PAGE);
    await writeFile(path.join(dir, "photo.jpg"), IMAGE);
    await symlink(path.join(dir, "page.html"), path.join(dir, "page.png"));
    await symlink(path.join(dir, "photo.jpg"), path.join(dir, "photo.html"));
    await symlink(path.join(dir, "photo.jpg"), path.join(dir, "photo.png"));
    await mkdir(path.join(dir, ".hidden"));
    await writeFile(path.join(dir, ".hidden", "icon.png"), IMAGE);
    await symlink(path.join(dir, ".hidden", "icon.png"), path.join(dir, "icon.png"));
    const app = express();
    app.use(async (req, res) => {
      const page = await openHtmlFile(path.join(dir, req.path), { workspaceRoot: dir, extension: EXTENSION, refusesTarget: () => false });
      if (page === null) {
        res.status(404).end();
        return;
      }
      await sendHtmlFile(req, res, page, () => CSP);
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });

  ["page.html", "page.png"].forEach((name) => {
    it(`sends the page behind ${name} as a document, with the CSP and the helper scripts`, async () => {
      const response = await get(name);
      assert.match(response.headers.get("content-type") ?? "", /^text\/html/);
      assert.equal(response.headers.get("content-security-policy"), CSP);
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.match(await response.text(), /<p>hi<\/p>[\s\S]*<script/);
    });
  });

  it("does not follow a link to an image in a hidden folder", async () => {
    assert.equal((await get("icon.png")).status, 404);
  });

  ["photo.jpg", "photo.png", "photo.html"].forEach((name) => {
    it(`sends the image behind ${name} unchanged, as the kind it is`, async () => {
      const response = await get(name);
      assert.equal(response.headers.get("content-type"), "image/jpeg");
      assert.equal(response.headers.get("x-content-type-options"), "nosniff");
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), IMAGE);
    });
  });
});
