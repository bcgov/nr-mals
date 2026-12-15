import reducer, {
  fetchAttachments,
  deleteAttachment,
  clearAttachments,
} from "./attachmentsSlice";
import { REQUEST_STATUS } from "../../utilities/constants";

jest.mock("../../utilities/api.ts", () => ({
  __esModule: true,
  default: {},
  ApiError: class ApiError extends Error {},
}));

const list = [{ id: 1, title: "Inspection report" }];
const loaded = reducer(undefined, {
  type: fetchAttachments.fulfilled.type,
  payload: list,
});

describe("attachmentsSlice", () => {
  test("stores the list when a request succeeds", () => {
    expect(loaded.attachments).toEqual({
      data: list,
      error: undefined,
      status: REQUEST_STATUS.FULFILLED,
    });
  });

  test("keeps the current list when a request fails", () => {
    const error = { code: 500, description: "Server error" };
    const state = reducer(loaded, {
      type: deleteAttachment.rejected.type,
      payload: error,
    });

    expect(state.attachments.data).toEqual(list);
    expect(state.attachments.error).toEqual(error);
    expect(state.attachments.status).toBe(REQUEST_STATUS.REJECTED);
  });

  test("clears the previous error when a new request starts", () => {
    const failed = reducer(loaded, {
      type: deleteAttachment.rejected.type,
      payload: { code: 500, description: "Server error" },
    });
    const state = reducer(failed, { type: fetchAttachments.pending.type });

    expect(state.attachments.error).toBeUndefined();
    expect(state.attachments.status).toBe(REQUEST_STATUS.PENDING);
    expect(state.attachments.data).toEqual(list);
  });

  test("clearAttachments resets the state", () => {
    const state = reducer(loaded, clearAttachments());
    expect(state.attachments.data).toBeUndefined();
    expect(state.attachments.status).toBe(REQUEST_STATUS.IDLE);
  });
});
