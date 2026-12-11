// Licence PDF attachments (MALS2-125).
//
// All roles can list and download (enforced where this router is mounted).
// Upload, replace and delete are limited to SYSTEM_ADMIN and INSPECTOR here.

const express = require("express");
const multer = require("multer");
const { withPrisma } = require("../../db/prisma");
const {
  populateAuditColumnsCreate,
  populateAuditColumnsUpdate,
} = require("../../utilities/auditing");
const constants = require("../../utilities/constants");
const roleValidation = require("../../middleware/roleValidation");
const attachment = require("../../models/attachment");
const {
  PDF_MIME_TYPE,
  getMaxSizeMb,
  getMaxSizeBytes,
  validateTitle,
  isPdf,
  sanitizeFileName,
  contentDisposition,
} = require("../../utilities/attachments");

const router = express.Router();

const EDIT_ROLES = [
  constants.SYSTEM_ROLES.SYSTEM_ADMIN,
  constants.SYSTEM_ROLES.INSPECTOR,
];

function sendError(res, code, description) {
  return res.status(code).send({ code, description });
}

// roleValidation reports a failed role check by passing a string to next(),
// which the global error handler turns into a 500. Report it as a 403 instead.
function requireRoles(roles) {
  const check = roleValidation(roles);
  return (req, res, next) =>
    check(req, res, (err) => {
      if (err === undefined) return next();
      if (typeof err === "string") return sendError(res, 403, err);
      return next(err);
    });
}

const upload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: "utf8",
  limits: () => ({ fileSize: getMaxSizeBytes(), files: 1, fields: 5 }),
});

// Reads an optional single "file" part plus text fields into req.file / req.body.
function receiveFile(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return sendError(
          res,
          413,
          `The file must be ${getMaxSizeMb()} MB or smaller.`
        );
      }
      return sendError(res, 400, err.message);
    }
    return next(err);
  });
}

// Returns an error message for an uploaded file, or null when it is acceptable.
function validateFile(file) {
  if (!file || !file.buffer || file.buffer.length === 0) {
    return "A PDF file is required.";
  }
  if (!isPdf(file.buffer)) {
    return "Only PDF files can be attached.";
  }
  return null;
}

async function fetchAttachments(client, licenceId) {
  const records = await client.mal_licence_attachment.findMany({
    where: { licence_id: licenceId },
    select: attachment.metadataSelect,
    orderBy: [{ create_timestamp: "desc" }, { id: "desc" }],
  });
  return records.map(attachment.convertToLogicalModel);
}

// List attachment details for a licence (no file contents).
router.get("/licence/:licenceId(\\d+)", async (req, res, next) => {
  const licenceId = parseInt(req.params.licenceId, 10);
  try {
    await withPrisma(async (client) =>
      res.send(await fetchAttachments(client, licenceId))
    );
  } catch (error) {
    next(error);
  }
});

// Download one attachment's PDF.
router.get("/:id(\\d+)/download", async (req, res, next) => {
  const id = parseInt(req.params.id, 10);
  try {
    await withPrisma(async (client) => {
      const record = await client.mal_licence_attachment.findUnique({
        where: { id },
        select: { file_name: true, mime_type: true, document_binary: true },
      });
      if (record === null) {
        return sendError(
          res,
          404,
          "The requested attachment could not be found."
        );
      }
      const contents = Buffer.from(record.document_binary);
      res.set({
        "Content-Type": record.mime_type || PDF_MIME_TYPE,
        "Content-Length": contents.length,
        "Content-Disposition": contentDisposition(record.file_name),
      });
      return res.send(contents);
    });
  } catch (error) {
    next(error);
  }
});

// Upload a new attachment to a licence. Multipart fields: file, title.
router.post(
  "/licence/:licenceId(\\d+)",
  requireRoles(EDIT_ROLES),
  receiveFile,
  async (req, res, next) => {
    const licenceId = parseInt(req.params.licenceId, 10);

    const title = validateTitle(req.body.title);
    if (title.error) return sendError(res, 400, title.error);
    const fileError = validateFile(req.file);
    if (fileError) return sendError(res, 400, fileError);

    return withPrisma(async (client) => {
      const licence = await client.mal_licence.findUnique({
        where: { id: licenceId },
        select: { id: true },
      });
      if (licence === null) {
        return sendError(res, 404, "The requested licence could not be found.");
      }

      const audit = populateAuditColumnsCreate({}, new Date());
      await client.mal_licence_attachment.create({
        data: {
          licence_id: licenceId,
          title: title.value,
          file_name: sanitizeFileName(req.file.originalname),
          mime_type: PDF_MIME_TYPE,
          file_size: req.file.buffer.length,
          document_binary: req.file.buffer,
          create_userid: audit.createdBy,
          create_timestamp: audit.createdOn,
          update_userid: audit.updatedBy,
          update_timestamp: audit.updatedOn,
        },
      });

      return res.send(await fetchAttachments(client, licenceId));
    }).catch(next);
  }
);

// Rename and/or replace the file of an attachment. Multipart fields, both
// optional but at least one required: file, title.
router.put(
  "/:id(\\d+)",
  requireRoles(EDIT_ROLES),
  receiveFile,
  async (req, res, next) => {
    const id = parseInt(req.params.id, 10);

    const data = {};
    if (req.body.title !== undefined) {
      const title = validateTitle(req.body.title);
      if (title.error) return sendError(res, 400, title.error);
      data.title = title.value;
    }
    if (req.file) {
      const fileError = validateFile(req.file);
      if (fileError) return sendError(res, 400, fileError);
      data.file_name = sanitizeFileName(req.file.originalname);
      data.mime_type = PDF_MIME_TYPE;
      data.file_size = req.file.buffer.length;
      data.document_binary = req.file.buffer;
    }
    if (Object.keys(data).length === 0) {
      return sendError(res, 400, "Provide a new title, a new file, or both.");
    }

    return withPrisma(async (client) => {
      const existing = await client.mal_licence_attachment.findUnique({
        where: { id },
        select: { licence_id: true },
      });
      if (existing === null) {
        return sendError(
          res,
          404,
          "The requested attachment could not be found."
        );
      }

      const audit = populateAuditColumnsUpdate({}, new Date());
      await client.mal_licence_attachment.update({
        where: { id },
        data: {
          ...data,
          update_userid: audit.updatedBy,
          update_timestamp: audit.updatedOn,
        },
      });

      return res.send(await fetchAttachments(client, existing.licence_id));
    }).catch(next);
  }
);

// Delete an attachment. Returns the licence's remaining attachments.
router.delete(
  "/:id(\\d+)",
  requireRoles(EDIT_ROLES),
  async (req, res, next) => {
    const id = parseInt(req.params.id, 10);
    return withPrisma(async (client) => {
      const existing = await client.mal_licence_attachment.findUnique({
        where: { id },
        select: { licence_id: true },
      });
      if (existing === null) {
        return sendError(
          res,
          404,
          "The requested attachment could not be found."
        );
      }

      await client.mal_licence_attachment.delete({ where: { id } });

      return res.send(await fetchAttachments(client, existing.licence_id));
    }).catch(next);
  }
);

module.exports = router;
