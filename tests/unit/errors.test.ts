import { describe, expect, it } from "vitest";
import { httpStatusFor, ServiceError } from "@/server/errors";

describe("httpStatusFor", () => {
  it("maps service errors to HTTP status codes", () => {
    expect(httpStatusFor(new ServiceError("NOT_FOUND", "x"))).toBe(404);
    expect(httpStatusFor(new ServiceError("FORBIDDEN", "x"))).toBe(403);
    expect(httpStatusFor(new ServiceError("INVALID", "x"))).toBe(422);
  });
});
