import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import { useDispatch, useSelector } from "react-redux";
import { Container, Table, Button, Alert } from "react-bootstrap";

import { REQUEST_STATUS, SYSTEM_ROLES } from "../../utilities/constants";
import { formatDateString } from "../../utilities/formatting.ts";
import { createDownload } from "../../utilities/downloading";

import { openModal } from "../../app/appSlice";
import { selectConfig } from "../config/configSlice";
import { ATTACHMENT } from "../../modals/AttachmentModal";
import { CONFIRMATION } from "../../modals/ConfirmationModal";

import {
  fetchAttachments,
  createAttachment,
  updateAttachment,
  deleteAttachment,
  downloadAttachment,
  clearAttachments,
  selectAttachments,
} from "./attachmentsSlice";
import { DEFAULT_MAX_SIZE_MB, formatFileSize } from "./attachmentUtility";

import RenderOnRole from "../../components/RenderOnRole";
import ErrorMessageRow from "../../components/ErrorMessageRow";

import "./Attachments.scss";

// Upload, replace and delete are limited to these roles (also enforced by the API).
export const ATTACHMENT_EDIT_ROLES = [
  SYSTEM_ROLES.SYSTEM_ADMIN,
  SYSTEM_ROLES.INSPECTOR,
];

export default function Attachments({ licenceId }) {
  const dispatch = useDispatch();
  const attachments = useSelector(selectAttachments);
  const config = useSelector(selectConfig);
  const [downloadError, setDownloadError] = useState(null);
  // Id of the attachment being downloaded, so its button can't be clicked twice.
  const [downloadingId, setDownloadingId] = useState(null);

  const maxSizeMb = config.data.attachmentMaxSizeMb || DEFAULT_MAX_SIZE_MB;

  useEffect(() => {
    dispatch(fetchAttachments(licenceId));
    return () => dispatch(clearAttachments());
  }, [dispatch, licenceId]);

  const { data, status, error } = attachments;
  const busy = status === REQUEST_STATUS.PENDING;

  const onUpload = () => {
    dispatch(
      openModal(
        ATTACHMENT,
        ({ title, file }) =>
          dispatch(createAttachment({ licenceId, title, file })),
        { maxSizeMb },
        "md"
      )
    );
  };

  const onReplace = (attachment) => {
    dispatch(
      openModal(
        ATTACHMENT,
        ({ title, file }) =>
          dispatch(updateAttachment({ id: attachment.id, title, file })),
        {
          attachmentId: attachment.id,
          title: attachment.title,
          fileName: attachment.fileName,
          maxSizeMb,
        },
        "md"
      )
    );
  };

  const onDelete = (attachment) => {
    dispatch(
      openModal(
        CONFIRMATION,
        () => dispatch(deleteAttachment(attachment.id)),
        {
          modalTitle: "Delete attachment",
          modalContent: (
            <>
              Delete <strong>{attachment.title}</strong>{" "}
              {`(${attachment.fileName})? This cannot be undone.`}
            </>
          ),
          buttonLabels: { cancel: "Cancel", confirm: "Delete" },
        },
        "md"
      )
    );
  };

  const onDownload = async (attachment) => {
    setDownloadError(null);
    setDownloadingId(attachment.id);
    try {
      const blob = await downloadAttachment(attachment.id);
      createDownload(blob, attachment.fileName);
    } catch (e) {
      setDownloadError(`Could not download ${attachment.fileName}.`);
    } finally {
      setDownloadingId(null);
    }
  };

  let errorMessage = null;
  if (status === REQUEST_STATUS.REJECTED && error) {
    errorMessage = `${error.code}: ${error.description}`;
  }

  let content;
  if (data === undefined) {
    content =
      status === REQUEST_STATUS.REJECTED ? null : (
        <div className="text-muted">Loading attachments...</div>
      );
  } else if (data.length === 0) {
    content = <div className="text-muted">No attachments.</div>;
  } else {
    content = (
      <Table striped size="sm" responsive hover className="attachments-table">
        <thead className="thead-dark">
          <tr>
            <th>Title</th>
            <th>File</th>
            <th className="text-nowrap">Size</th>
            <th className="text-nowrap">Uploaded</th>
            <th className="text-nowrap">By</th>
            <th aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {data.map((attachment) => (
            <tr key={attachment.id}>
              <td className="attachment-title">{attachment.title}</td>
              <td className="attachment-file-name">{attachment.fileName}</td>
              <td className="text-nowrap">
                {formatFileSize(attachment.fileSize)}
              </td>
              <td className="text-nowrap">
                {formatDateString(attachment.createdOn)}
              </td>
              <td className="text-nowrap">{attachment.createdBy}</td>
              <td className="text-nowrap text-right">
                <Button
                  variant="link"
                  size="sm"
                  disabled={downloadingId === attachment.id}
                  onClick={() => onDownload(attachment)}
                >
                  {downloadingId === attachment.id
                    ? "Downloading..."
                    : "Download"}
                </Button>
                <RenderOnRole roles={ATTACHMENT_EDIT_ROLES}>
                  <Button
                    variant="link"
                    size="sm"
                    disabled={busy}
                    onClick={() => onReplace(attachment)}
                  >
                    Replace
                  </Button>
                  <Button
                    variant="link"
                    size="sm"
                    className="text-danger"
                    disabled={busy}
                    onClick={() => onDelete(attachment)}
                  >
                    Delete
                  </Button>
                </RenderOnRole>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    );
  }

  return (
    <section>
      <h3 className="mt-3 mb-3">
        Attachments
        <RenderOnRole roles={ATTACHMENT_EDIT_ROLES}>
          <Button
            size="sm"
            variant="primary"
            className="float-right mr-3"
            disabled={busy}
            onClick={onUpload}
          >
            {busy && data !== undefined ? "Saving..." : "Upload PDF"}
          </Button>
        </RenderOnRole>
      </h3>
      <hr />
      <Container className="mt-3 mb-4">
        {content}
        <ErrorMessageRow errorMessage={errorMessage} />
        {downloadError ? (
          <Alert variant="danger" className="mt-2">
            {downloadError}
          </Alert>
        ) : null}
      </Container>
    </section>
  );
}

Attachments.propTypes = {
  licenceId: PropTypes.number.isRequired,
};
