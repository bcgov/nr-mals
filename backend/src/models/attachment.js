// Logical model for mal_licence_attachment. The file contents are never part of
// the logical model; they are only sent by the download route.

function convertToLogicalModel(input) {
  return {
    id: input.id,
    licenceId: input.licence_id,
    title: input.title,
    fileName: input.file_name,
    mimeType: input.mime_type,
    fileSize: input.file_size,
    createdBy: input.create_userid,
    createdOn: input.create_timestamp,
    updatedBy: input.update_userid,
    updatedOn: input.update_timestamp,
  };
}

// Columns to select when listing attachments: everything except the binary.
const metadataSelect = {
  id: true,
  licence_id: true,
  title: true,
  file_name: true,
  mime_type: true,
  file_size: true,
  create_userid: true,
  create_timestamp: true,
  update_userid: true,
  update_timestamp: true,
};

module.exports = {
  convertToLogicalModel,
  metadataSelect,
};
