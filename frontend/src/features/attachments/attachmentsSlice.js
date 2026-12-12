import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";

import Api, { ApiError } from "../../utilities/api.ts";
import { REQUEST_STATUS } from "../../utilities/constants";

// Uploads can be slow on a poor connection; allow more time than usual.
const UPLOAD_TIMEOUT = 300000;

function rejectWith(error, thunkApi) {
  if (error instanceof ApiError) {
    return thunkApi.rejectWithValue(error.serialize());
  }
  return thunkApi.rejectWithValue({ code: -1, description: error.message });
}

function toFormData({ title, file }) {
  const formData = new FormData();
  if (title !== undefined) formData.append("title", title);
  if (file) formData.append("file", file, file.name);
  return formData;
}

export const fetchAttachments = createAsyncThunk(
  "attachments/fetchAttachments",
  async (licenceId, thunkApi) => {
    try {
      const response = await Api.get(`attachments/licence/${licenceId}`);
      return response.data;
    } catch (error) {
      return rejectWith(error, thunkApi);
    }
  }
);

export const createAttachment = createAsyncThunk(
  "attachments/createAttachment",
  async ({ licenceId, title, file }, thunkApi) => {
    try {
      const response = await Api.post(
        `attachments/licence/${licenceId}`,
        toFormData({ title, file }),
        UPLOAD_TIMEOUT
      );
      return response.data;
    } catch (error) {
      return rejectWith(error, thunkApi);
    }
  }
);

// Rename and/or replace the file. Leave title or file undefined to keep it.
export const updateAttachment = createAsyncThunk(
  "attachments/updateAttachment",
  async ({ id, title, file }, thunkApi) => {
    try {
      const response = await Api.put(
        `attachments/${id}`,
        toFormData({ title, file }),
        UPLOAD_TIMEOUT
      );
      return response.data;
    } catch (error) {
      return rejectWith(error, thunkApi);
    }
  }
);

export const deleteAttachment = createAsyncThunk(
  "attachments/deleteAttachment",
  async (id, thunkApi) => {
    try {
      const response = await Api.delete(`attachments/${id}`);
      return response.data;
    } catch (error) {
      return rejectWith(error, thunkApi);
    }
  }
);

// Not stored in Redux: returns the PDF as a Blob for the caller to save.
export async function downloadAttachment(id) {
  const response = await Api.getApiInstance().get(
    `attachments/${id}/download`,
    { responseType: "blob", timeout: UPLOAD_TIMEOUT }
  );
  return response.data;
}

const initialState = {
  attachments: {
    data: undefined,
    error: undefined,
    status: REQUEST_STATUS.IDLE,
  },
};

function pending(state) {
  state.attachments.error = undefined;
  state.attachments.status = REQUEST_STATUS.PENDING;
}

function fulfilled(state, action) {
  state.attachments.data = action.payload;
  state.attachments.error = undefined;
  state.attachments.status = REQUEST_STATUS.FULFILLED;
}

// Keep the current list on failure so it does not disappear from the page.
function rejected(state, action) {
  state.attachments.error = action.payload;
  state.attachments.status = REQUEST_STATUS.REJECTED;
}

export const attachmentsSlice = createSlice({
  name: "attachments",
  initialState,
  reducers: {
    clearAttachments: () => initialState,
  },
  extraReducers: (builder) => {
    [
      fetchAttachments,
      createAttachment,
      updateAttachment,
      deleteAttachment,
    ].forEach((thunk) => {
      builder
        .addCase(thunk.pending, pending)
        .addCase(thunk.fulfilled, fulfilled)
        .addCase(thunk.rejected, rejected);
    });
  },
});

export const { clearAttachments } = attachmentsSlice.actions;

export const selectAttachments = (state) => state.attachments.attachments;

export default attachmentsSlice.reducer;
