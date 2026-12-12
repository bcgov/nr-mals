import React, { useState } from "react";
import PropTypes from "prop-types";
import { Button, Modal, Form } from "react-bootstrap";
import { useForm } from "react-hook-form";

import {
  TITLE_MAX_LENGTH,
  DEFAULT_MAX_SIZE_MB,
  validateFile,
  formatFileSize,
} from "../features/attachments/attachmentUtility";

export const ATTACHMENT = "ATTACHMENT_MODAL";

// Upload a new PDF (no attachmentId), or replace the PDF of an existing one.
// A file is required either way; the title can be changed when replacing.
export default function AttachmentModal({
  attachmentId,
  title,
  fileName,
  maxSizeMb,
  closeModal,
  submit,
}) {
  const isReplace = attachmentId !== null;
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    reValidateMode: "onBlur",
    defaultValues: { title: title || "" },
  });

  const onFileChange = (event) => {
    const chosen = event.target.files && event.target.files[0];
    setFile(chosen || null);
    setFileError(chosen ? validateFile(chosen, maxSizeMb) : null);
  };

  const onSubmit = (data) => {
    const error = validateFile(file, maxSizeMb);
    if (error) {
      setFileError(error);
      return;
    }
    submit({ attachmentId, title: data.title.trim(), file });
  };

  return (
    <Form onSubmit={handleSubmit(onSubmit)} noValidate>
      <Modal.Header closeButton>
        <Modal.Title>{isReplace ? "Replace PDF" : "Upload PDF"}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <Form.Group controlId="attachmentTitle">
          <Form.Label>Title</Form.Label>
          <Form.Control
            type="text"
            maxLength={TITLE_MAX_LENGTH}
            placeholder="e.g. Inspection report"
            isInvalid={!!errors.title}
            {...register("title", {
              validate: (value) =>
                (value || "").trim() !== "" || "Please enter a title.",
              maxLength: {
                value: TITLE_MAX_LENGTH,
                message: `The title must be ${TITLE_MAX_LENGTH} characters or fewer.`,
              },
            })}
          />
          <Form.Control.Feedback type="invalid">
            {errors.title && errors.title.message}
          </Form.Control.Feedback>
        </Form.Group>
        <Form.Group controlId="attachmentFile">
          <Form.Label>{isReplace ? "New PDF file" : "PDF file"}</Form.Label>
          <Form.Control
            type="file"
            accept="application/pdf,.pdf"
            onChange={onFileChange}
            isInvalid={!!fileError}
          />
          <Form.Control.Feedback type="invalid">{fileError}</Form.Control.Feedback>
          <Form.Text muted>
            {isReplace && fileName ? `Replaces ${fileName}. ` : null}
            {file && !fileError
              ? `Size: ${formatFileSize(file.size)}. `
              : null}
            PDF only, up to {maxSizeMb} MB.
          </Form.Text>
        </Form.Group>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={closeModal}>
          Cancel
        </Button>
        <Button variant="primary" type="submit">
          {isReplace ? "Replace" : "Upload"}
        </Button>
      </Modal.Footer>
    </Form>
  );
}

AttachmentModal.propTypes = {
  attachmentId: PropTypes.number,
  title: PropTypes.string,
  fileName: PropTypes.string,
  maxSizeMb: PropTypes.number,
  closeModal: PropTypes.func.isRequired,
  submit: PropTypes.func.isRequired,
};

AttachmentModal.defaultProps = {
  attachmentId: null,
  title: null,
  fileName: null,
  maxSizeMb: DEFAULT_MAX_SIZE_MB,
};
