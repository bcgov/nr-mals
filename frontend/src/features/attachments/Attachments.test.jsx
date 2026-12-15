import React from "react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";

import Api from "../../utilities/api.ts";
import appReducer, { fetchCurrentUser } from "../../app/appSlice";
import configReducer from "../config/configSlice";
import attachmentsReducer from "./attachmentsSlice";
import ModalComponent from "../../components/ModalComponent";
import { SYSTEM_ROLES } from "../../utilities/constants";
import { createDownload } from "../../utilities/downloading";
import Attachments from "./Attachments";

jest.mock("react-datepicker/dist/react-datepicker.css", () => ({}));
jest.mock("../../utilities/downloading", () => ({ createDownload: jest.fn() }));
jest.mock("../../utilities/api.ts", () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
    getApiInstance: jest.fn(),
  },
  ApiError: class ApiError extends Error {},
}));

const report = {
  id: 1,
  licenceId: 10,
  title: "Inspection report",
  fileName: "scan.pdf",
  mimeType: "application/pdf",
  fileSize: 2 * 1024 * 1024,
  createdBy: "INSPECTOR1",
  createdOn: "2026-12-10T19:00:00.000Z",
};
const followUp = { ...report, id: 2, title: "Follow up", fileName: "two.pdf" };

const renderAs = (roleId) => {
  const store = configureStore({
    reducer: {
      app: appReducer,
      config: configReducer,
      attachments: attachmentsReducer,
    },
    middleware: (getDefault) => getDefault({ serializableCheck: false }),
  });
  store.dispatch({
    type: fetchCurrentUser.fulfilled.type,
    payload: { roleId },
  });
  render(
    <Provider store={store}>
      <Attachments licenceId={10} />
      <ModalComponent />
    </Provider>
  );
  return store;
};

beforeEach(() => {
  jest.clearAllMocks();
  Api.get.mockResolvedValue({ data: [report] });
});

describe("Attachments", () => {
  test("lists the licence's attachments", async () => {
    renderAs(SYSTEM_ROLES.READ_ONLY);

    expect(await screen.findByText("Inspection report")).toBeInTheDocument();
    expect(Api.get).toHaveBeenCalledWith("attachments/licence/10");
    expect(screen.getByText("scan.pdf")).toBeInTheDocument();
    expect(screen.getByText("2.0 MB")).toBeInTheDocument();
    expect(screen.getByText("INSPECTOR1")).toBeInTheDocument();
  });

  test("shows a message when there are none", async () => {
    Api.get.mockResolvedValue({ data: [] });
    renderAs(SYSTEM_ROLES.READ_ONLY);
    expect(await screen.findByText("No attachments.")).toBeInTheDocument();
  });

  test.each([
    ["READ_ONLY", SYSTEM_ROLES.READ_ONLY],
    ["USER", SYSTEM_ROLES.USER],
  ])("%s can only download", async (_name, roleId) => {
    renderAs(roleId);
    await screen.findByText("Inspection report");

    expect(
      screen.getByRole("button", { name: "Download" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload PDF" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Replace" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });

  test.each([
    ["SYSTEM_ADMIN", SYSTEM_ROLES.SYSTEM_ADMIN],
    ["INSPECTOR", SYSTEM_ROLES.INSPECTOR],
  ])("%s can upload, replace and delete", async (_name, roleId) => {
    renderAs(roleId);
    await screen.findByText("Inspection report");

    expect(
      screen.getByRole("button", { name: "Upload PDF" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  test("uploads a PDF through the dialog", async () => {
    Api.post.mockResolvedValue({ data: [followUp, report] });
    renderAs(SYSTEM_ROLES.INSPECTOR);
    await screen.findByText("Inspection report");

    fireEvent.click(screen.getByRole("button", { name: "Upload PDF" }));
    const dialog = await screen.findByRole("dialog");
    const file = new File(["%PDF-1.4"], "two.pdf", { type: "application/pdf" });
    fireEvent.change(within(dialog).getByLabelText("Title"), {
      target: { value: "Follow up" },
    });
    fireEvent.change(within(dialog).getByLabelText("PDF file"), {
      target: { files: [file] },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Upload" }));

    expect(await screen.findByText("Follow up")).toBeInTheDocument();
    const [url, formData] = Api.post.mock.calls[0];
    expect(url).toBe("attachments/licence/10");
    expect(formData.get("title")).toBe("Follow up");
    expect(formData.get("file").name).toBe("two.pdf");
  });

  test("deletes after confirming", async () => {
    Api.delete.mockResolvedValue({ data: [] });
    renderAs(SYSTEM_ROLES.SYSTEM_ADMIN);
    await screen.findByText("Inspection report");

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    expect(Api.delete).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

    expect(await screen.findByText("No attachments.")).toBeInTheDocument();
    expect(Api.delete).toHaveBeenCalledWith("attachments/1");
  });

  test("keeps the list and shows the error when an upload fails", async () => {
    const { ApiError } = jest.requireMock("../../utilities/api.ts");
    const error = new ApiError();
    error.serialize = () => ({ code: 413, description: "Too big" });
    Api.post.mockRejectedValue(error);
    renderAs(SYSTEM_ROLES.INSPECTOR);
    await screen.findByText("Inspection report");

    fireEvent.click(screen.getByRole("button", { name: "Upload PDF" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Title"), {
      target: { value: "Big" },
    });
    fireEvent.change(within(dialog).getByLabelText("PDF file"), {
      target: {
        files: [new File(["%PDF"], "big.pdf", { type: "application/pdf" })],
      },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Upload" }));

    expect(await screen.findByText("413: Too big")).toBeInTheDocument();
    expect(screen.getByText("Inspection report")).toBeInTheDocument();
  });

  test("replaces a file through the dialog", async () => {
    const revised = { ...report, title: "Revised report", fileName: "new.pdf" };
    Api.put.mockResolvedValue({ data: [revised] });
    renderAs(SYSTEM_ROLES.INSPECTOR);
    await screen.findByText("Inspection report");

    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Title")).toHaveValue(
      "Inspection report"
    );
    fireEvent.change(within(dialog).getByLabelText("Title"), {
      target: { value: "Revised report" },
    });
    fireEvent.change(within(dialog).getByLabelText("New PDF file"), {
      target: {
        files: [new File(["%PDF-1.4"], "new.pdf", { type: "application/pdf" })],
      },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Replace" }));

    expect(await screen.findByText("Revised report")).toBeInTheDocument();
    const [url, formData] = Api.put.mock.calls[0];
    expect(url).toBe("attachments/1");
    expect(formData.get("title")).toBe("Revised report");
    expect(formData.get("file").name).toBe("new.pdf");
  });

  test("shows the file name in the delete confirmation", async () => {
    renderAs(SYSTEM_ROLES.SYSTEM_ADMIN);
    await screen.findByText("Inspection report");

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");

    expect(dialog).toHaveTextContent(
      "Delete Inspection report (scan.pdf)? This cannot be undone."
    );
  });

  test("downloads the PDF with its file name", async () => {
    const blob = new Blob(["%PDF-1.4"], { type: "application/pdf" });
    let finish;
    const get = jest.fn(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ data: blob });
        })
    );
    Api.getApiInstance.mockReturnValue({ get });
    renderAs(SYSTEM_ROLES.READ_ONLY);
    await screen.findByText("Inspection report");

    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    // While it downloads the button can't be clicked again.
    const busyButton = await screen.findByRole("button", {
      name: "Downloading...",
    });
    expect(busyButton).toBeDisabled();
    expect(get).toHaveBeenCalledWith(
      "attachments/1/download",
      expect.objectContaining({ responseType: "blob" })
    );

    finish();
    expect(
      await screen.findByRole("button", { name: "Download" })
    ).toBeEnabled();
    expect(createDownload).toHaveBeenCalledWith(blob, "scan.pdf");
  });

  test("shows an error when a download fails", async () => {
    Api.getApiInstance.mockReturnValue({
      get: jest.fn().mockRejectedValue(new Error("Network Error")),
    });
    renderAs(SYSTEM_ROLES.READ_ONLY);
    await screen.findByText("Inspection report");

    fireEvent.click(screen.getByRole("button", { name: "Download" }));

    expect(
      await screen.findByText("Could not download scan.pdf.")
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Download" })).toBeEnabled()
    );
    expect(createDownload).not.toHaveBeenCalled();
  });
});
