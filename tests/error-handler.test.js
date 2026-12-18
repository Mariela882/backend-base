import test from "node:test";
import assert from "node:assert/strict";
import { errorHandler } from "../src/middlewares/error-handler.js";

test("responde 503 con instrucciones si falta la tabla LeaveRequest", () => {
  let statusCode;
  let responseBody;
  const response = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      responseBody = body;
      return this;
    },
  };

  errorHandler(
    { code: "P2021", meta: { table: "public.LeaveRequest" } },
    {},
    response,
    () => {},
  );

  assert.equal(statusCode, 503);
  assert.match(responseBody.error, /npm run db:push/);
});
