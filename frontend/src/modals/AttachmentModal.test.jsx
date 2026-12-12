import React from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import AttachmentModal from "./AttachmentModal";

const MB = 1024 * 1024;

const pdf = (name = "scan.pdf", size = 1000) => {
  const file = new File(["%PDF-1.4"], name, { type: "application/pdf" });
  Object.defineProperty(file, "size", { value: size });
  return file;
};

const setup = (props = {}) => {
  const submit = jest.fn();
  const closeModal = jest.fn();
  render(<AttachmentModal submit={submit} closeModal={closeModal} {...props} />);
  return {
    submit,
    closeModal,
    title: () => screen.getByLabelText("Title"),
    chooseFile: (file) =>
      fireEvent.change(screen.getByLabelText(/file/i), {
        target: { files: [file] },
      }),
    setTitle: (value) =>
      fireEvent.change(screen.getByLabelText("Title"), { target: { value } }),
    clickSubmit: (name) =>
      fireEvent.click(screen.getByRole("button", { name })),
  };
};

describe("AttachmentModal - upload", () => {
  test("submits the trimmed title and the chosen file", async () => {
    const { submit, setTitle, chooseFile, clickSubmit } = setup();
    const file = pdf();

    setTitle("  Inspection report ");
    chooseFile(file);
    clickSubmit("Upload");

    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith({
        attachmentId: null,
        title: "Inspection report",
        file,
      })
    );
  });

  test("requires a title", async () => {
    const { submit, chooseFile, clickSubmit } = setup();

    chooseFile(pdf());
    clickSubmit("Upload");

    expect(await screen.findByText("Please enter a title.")).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });

  test("requires a file", async () => {
    const { submit, setTitle, clickSubmit } = setup();

    setTitle("Follow up");
    clickSubmit("Upload");

    expect(
      await screen.findByText("Please choose a PDF file.")
    ).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });

  test("rejects a file over the configured limit", async () => {
    const { submit, setTitle, chooseFile, clickSubmit } = setup({
      maxSizeMb: 5,
    });

    setTitle("Big scan");
    chooseFile(pdf("big.pdf", 6 * MB));
    expect(
      screen.getByText("The file must be 5 MB or smaller.")
    ).toBeInTheDocument();

    await act(async () => clickSubmit("Upload"));
    expect(submit).not.toHaveBeenCalled();
  });

  test("limits the title to 256 characters", () => {
    const { title } = setup();
    expect(title()).toHaveAttribute("maxLength", "256");
  });

  test("Cancel closes without submitting", () => {
    const { submit, closeModal } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(closeModal).toHaveBeenCalled();
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("AttachmentModal - replace", () => {
  const replaceProps = {
    attachmentId: 7,
    title: "Inspection report",
    fileName: "scan.pdf",
  };

  test("shows the current title and the file being replaced", () => {
    const { title } = setup(replaceProps);
    expect(screen.getByText("Replace PDF")).toBeInTheDocument();
    expect(title()).toHaveValue("Inspection report");
    expect(screen.getByText(/Replaces scan.pdf/)).toBeInTheDocument();
  });

  test("requires a new file", async () => {
    const { submit, clickSubmit } = setup(replaceProps);

    clickSubmit("Replace");

    expect(
      await screen.findByText("Please choose a PDF file.")
    ).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });

  test("submits the new file with the current title", async () => {
    const { submit, chooseFile, clickSubmit } = setup(replaceProps);
    const file = pdf("new.pdf");

    chooseFile(file);
    clickSubmit("Replace");

    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith({
        attachmentId: 7,
        title: "Inspection report",
        file,
      })
    );
  });

  test("can change the title while replacing", async () => {
    const { submit, setTitle, chooseFile, clickSubmit } = setup(replaceProps);
    const file = pdf("revised.pdf");

    setTitle("Inspection report – revised");
    chooseFile(file);
    clickSubmit("Replace");

    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith({
        attachmentId: 7,
        title: "Inspection report – revised",
        file,
      })
    );
  });
});
