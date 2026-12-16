/* global fetch, FormData, Blob -- built into Node 18+, which runs these tests */
import { createRequire } from "module";
import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
} from "vitest";

// Tests the attachments router over real HTTP with the real multer and audit
// helpers. Only the database (withPrisma) and the user/role lookup
// (roleValidation) are replaced, so no database is needed.

const require = createRequire(import.meta.url);
const express = require("express");
const httpContext = require("express-http-context");
const constants = require("../../utilities/constants");

const { SYSTEM_ADMIN, INSPECTOR, USER, READ_ONLY } = constants.SYSTEM_ROLES;
const NO_PERMISSION = "User does not have appropriate permissions.";

const client = {
  mal_licence: { findUnique: vi.fn() },
  mal_licence_attachment: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
};

// Puts a stand-in module in Node's require cache, so the router gets it
// instead of the real one.
function stubModule(request, exports) {
  const filename = require.resolve(request);
  require.cache[filename] = {
    id: filename,
    filename,
    loaded: true,
    children: [],
    exports,
  };
}

stubModule("../../db/prisma", { withPrisma: (run) => run(client) });
// Same contract as the real middleware: a string passed to next() on denial.
stubModule("../../middleware/roleValidation", (roles) => (req, res, next) =>
  roles.includes(req.currentUser.roleId) ? next() : next(NO_PERMISSION)
);

const attachmentsRouter = require("./attachments");

const PDF = Buffer.from("%PDF-1.4\n%test\n");
const record = {
  id: 7,
  licence_id: 10,
  title: "Inspection report",
  file_name: "scan.pdf",
  mime_type: "application/pdf",
  file_size: PDF.length,
  create_userid: "INSPECTOR1",
  create_timestamp: new Date("2026-12-10T19:00:00.000Z"),
  update_userid: "INSPECTOR1",
  update_timestamp: new Date("2026-12-10T19:00:00.000Z"),
};
const notFound = () => Object.assign(new Error("No record"), { code: "P2025" });

let server;
let baseUrl;

beforeAll(async () => {
  const app = express();
  app.use(httpContext.middleware);
  // Stands in for the Keycloak and user middleware in server.js.
  app.use((req, res, next) => {
    req.currentUser = {
      idir_username: "TESTER",
      roleId: Number(req.get("x-test-role")),
    };
    httpContext.set("currentUser", req.currentUser);
    next();
  });
  app.use("/attachments", attachmentsRouter);
  // Same idea as server.js: anything passed to next(err) becomes a 500.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) =>
    res.status(500).send({ code: 500, description: String(err) })
  );
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/attachments`;
});

afterAll(() => new Promise((resolve) => server.close(resolve)));

beforeEach(() => {
  vi.resetAllMocks();
  client.mal_licence.findUnique.mockResolvedValue({ id: 10 });
  client.mal_licence_attachment.findMany.mockResolvedValue([record]);
  client.mal_licence_attachment.create.mockResolvedValue(record);
  client.mal_licence_attachment.update.mockResolvedValue({ licence_id: 10 });
  client.mal_licence_attachment.delete.mockResolvedValue({ licence_id: 10 });
});

afterEach(() => {
  delete process.env.ATTACHMENT_MAX_SIZE_MB;
});

function form({ title, file = PDF, fileName = "scan.pdf" } = {}) {
  const body = new FormData();
  if (title !== undefined) body.append("title", title);
  if (file) body.append("file", new Blob([file]), fileName);
  return body;
}

function call(method, path, roleId, body) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { "x-test-role": String(roleId) },
    body,
  });
}

describe("GET /licence/:licenceId", () => {
  it.each([READ_ONLY, USER, INSPECTOR, SYSTEM_ADMIN])(
    "lists attachment details for role %s, without file contents",
    async (roleId) => {
      const res = await call("GET", "/licence/10", roleId);

      expect(res.status).toBe(200);
      expect(await res.json()).toEqual([
        expect.objectContaining({
          id: 7,
          licenceId: 10,
          title: "Inspection report",
          fileName: "scan.pdf",
          createdBy: "INSPECTOR1",
        }),
      ]);
      const query = client.mal_licence_attachment.findMany.mock.calls[0][0];
      expect(query.where).toEqual({ licence_id: 10 });
      expect(query.select.document_binary).toBeUndefined();
    }
  );

  it("passes database errors on", async () => {
    client.mal_licence_attachment.findMany.mockRejectedValue(new Error("down"));
    const res = await call("GET", "/licence/10", READ_ONLY);
    expect(res.status).toBe(500);
  });
});

describe("GET /:id/download", () => {
  it("sends the PDF with its file name", async () => {
    client.mal_licence_attachment.findUnique.mockResolvedValue({
      file_name: "Rapport été.pdf",
      mime_type: "application/pdf",
      document_binary: new Uint8Array(PDF),
    });

    const res = await call("GET", "/7/download", READ_ONLY);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toContain(
      "filename*=UTF-8''Rapport%20%C3%A9t%C3%A9.pdf"
    );
    expect(Buffer.from(await res.arrayBuffer()).equals(PDF)).toBe(true);
  });

  it("returns 404 for an unknown attachment", async () => {
    client.mal_licence_attachment.findUnique.mockResolvedValue(null);
    const res = await call("GET", "/99/download", READ_ONLY);
    expect(res.status).toBe(404);
  });
});

describe("POST /licence/:licenceId", () => {
  it.each([INSPECTOR, SYSTEM_ADMIN])(
    "uploads a PDF for role %s",
    async (roleId) => {
      const res = await call(
        "POST",
        "/licence/10",
        roleId,
        form({ title: "  Inspection report  " })
      );

      expect(res.status).toBe(200);
      expect(await res.json()).toHaveLength(1);
      const { data } = client.mal_licence_attachment.create.mock.calls[0][0];
      expect(data).toMatchObject({
        licence_id: 10,
        title: "Inspection report",
        file_name: "scan.pdf",
        mime_type: "application/pdf",
        file_size: PDF.length,
        create_userid: "TESTER",
        update_userid: "TESTER",
      });
      expect(Buffer.from(data.document_binary).equals(PDF)).toBe(true);
    }
  );

  it.each([READ_ONLY, USER])("returns 403 for role %s", async (roleId) => {
    const res = await call("POST", "/licence/10", roleId, form({ title: "x" }));

    expect(res.status).toBe(403);
    expect((await res.json()).description).toBe(NO_PERMISSION);
    expect(client.mal_licence_attachment.create).not.toHaveBeenCalled();
  });

  it.each([
    ["no title", undefined],
    ["a blank title", "   "],
    ["a title over 256 characters", "x".repeat(257)],
  ])("returns 400 for %s", async (_name, title) => {
    const res = await call("POST", "/licence/10", INSPECTOR, form({ title }));
    expect(res.status).toBe(400);
    expect(client.mal_licence_attachment.create).not.toHaveBeenCalled();
  });

  it("accepts a title of exactly 256 characters", async () => {
    const title = "x".repeat(256);
    const res = await call("POST", "/licence/10", INSPECTOR, form({ title }));
    expect(res.status).toBe(200);
  });

  it("returns 400 when there is no file", async () => {
    const res = await call(
      "POST",
      "/licence/10",
      INSPECTOR,
      form({ title: "Report", file: null })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).description).toBe("A PDF file is required.");
  });

  it("returns 400 when the file is not really a PDF", async () => {
    const res = await call(
      "POST",
      "/licence/10",
      INSPECTOR,
      form({
        title: "Report",
        file: Buffer.from("MZ not a pdf"),
        fileName: "a.pdf",
      })
    );
    expect(res.status).toBe(400);
    expect((await res.json()).description).toBe(
      "Only PDF files can be attached."
    );
  });

  it("returns 413 when the file is over the configured limit", async () => {
    process.env.ATTACHMENT_MAX_SIZE_MB = "0.001"; // about 1 KB
    const big = Buffer.concat([PDF, Buffer.alloc(2048)]);

    const res = await call(
      "POST",
      "/licence/10",
      INSPECTOR,
      form({ title: "Report", file: big })
    );

    expect(res.status).toBe(413);
    expect((await res.json()).description).toBe(
      "The file must be 0.001 MB or smaller."
    );
    expect(client.mal_licence_attachment.create).not.toHaveBeenCalled();
  });

  it("returns 404 for an unknown licence", async () => {
    client.mal_licence.findUnique.mockResolvedValue(null);
    const res = await call(
      "POST",
      "/licence/99",
      INSPECTOR,
      form({ title: "x" })
    );
    expect(res.status).toBe(404);
    expect(client.mal_licence_attachment.create).not.toHaveBeenCalled();
  });

  it("keeps only the base name of the uploaded file", async () => {
    await call(
      "POST",
      "/licence/10",
      INSPECTOR,
      form({ title: "x", fileName: "C:\\scans\\report.pdf" })
    );
    const { data } = client.mal_licence_attachment.create.mock.calls[0][0];
    expect(data.file_name).toBe("report.pdf");
  });
});

describe("PUT /:id", () => {
  it("replaces the file and title and records who changed it", async () => {
    const res = await call(
      "PUT",
      "/7",
      INSPECTOR,
      form({ title: "Revised", fileName: "new.pdf" })
    );

    expect(res.status).toBe(200);
    const {
      where,
      data,
    } = client.mal_licence_attachment.update.mock.calls[0][0];
    expect(where).toEqual({ id: 7 });
    expect(data).toMatchObject({
      title: "Revised",
      file_name: "new.pdf",
      file_size: PDF.length,
      update_userid: "TESTER",
    });
    expect(data.create_userid).toBeUndefined();
    expect(client.mal_licence_attachment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { licence_id: 10 } })
    );
  });

  it("can change only the title", async () => {
    const res = await call(
      "PUT",
      "/7",
      SYSTEM_ADMIN,
      form({ title: "New", file: null })
    );

    expect(res.status).toBe(200);
    const { data } = client.mal_licence_attachment.update.mock.calls[0][0];
    expect(data.title).toBe("New");
    expect(data.document_binary).toBeUndefined();
  });

  it("returns 400 when neither a title nor a file is given", async () => {
    const res = await call("PUT", "/7", INSPECTOR, form({ file: null }));
    expect(res.status).toBe(400);
    expect(client.mal_licence_attachment.update).not.toHaveBeenCalled();
  });

  it.each([READ_ONLY, USER])("returns 403 for role %s", async (roleId) => {
    const res = await call("PUT", "/7", roleId, form({ title: "x" }));
    expect(res.status).toBe(403);
    expect(client.mal_licence_attachment.update).not.toHaveBeenCalled();
  });

  it("returns 404 when the attachment does not exist", async () => {
    client.mal_licence_attachment.update.mockRejectedValue(notFound());
    const res = await call("PUT", "/99", INSPECTOR, form({ title: "x" }));
    expect(res.status).toBe(404);
  });
});

describe("DELETE /:id", () => {
  it("deletes and returns the licence's remaining attachments", async () => {
    client.mal_licence_attachment.findMany.mockResolvedValue([]);

    const res = await call("DELETE", "/7", SYSTEM_ADMIN);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
    expect(client.mal_licence_attachment.delete).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 7 } })
    );
  });

  it.each([READ_ONLY, USER])("returns 403 for role %s", async (roleId) => {
    const res = await call("DELETE", "/7", roleId);
    expect(res.status).toBe(403);
    expect(client.mal_licence_attachment.delete).not.toHaveBeenCalled();
  });

  it("returns 404 when the attachment was already deleted", async () => {
    client.mal_licence_attachment.delete.mockRejectedValue(notFound());
    const res = await call("DELETE", "/7", INSPECTOR);
    expect(res.status).toBe(404);
  });

  it("passes other database errors on", async () => {
    client.mal_licence_attachment.delete.mockRejectedValue(new Error("down"));
    const res = await call("DELETE", "/7", INSPECTOR);
    expect(res.status).toBe(500);
  });
});
